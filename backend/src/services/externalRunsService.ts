import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import { getProjectById } from "./projectService.js";
import {
  classifyTestFailure,
  computeFailureFingerprint,
  stripAnsi,
} from "./failureClassifierService.js";
import {
  createGitHubIssue,
  findOpenGitHubIssueByFingerprint,
  isGitHubIssueOpen,
} from "./githubService.js";
import type {
  ExternalGitHubIssueStatus,
  ExternalRunEnvironment,
  ExternalRunSource,
  ExternalTestAttachment,
  ExternalTestResultRecord,
  ExternalTestRunRecord,
  ExternalTestStatus,
  PlaywrightIntegrationConfig,
  ProjectRecord,
} from "../types/index.js";

const DEFAULT_ISSUE_LABELS = ["bug", "playwright", "automated-test"];
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB per uploaded attachment

function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function getIntegrationEndpointUrl(): string {
  return `http://127.0.0.1:${env.port}/api/integrations/playwright/runs`;
}

function getApiBaseUrl(): string {
  return `http://127.0.0.1:${env.port}`;
}

function sanitizeFileName(raw: string, fallbackExt = ".bin"): string {
  const base = path.basename(raw || "artifact").replace(/[^a-zA-Z0-9._-]/g, "_");
  const trimmed = base.slice(0, 120) || `artifact${fallbackExt}`;
  return trimmed.startsWith(".") ? `artifact${trimmed}` : trimmed;
}

function inferAttachmentKind(
  name: string,
  contentType: string
): "screenshot" | "trace" | "video" | "other" {
  const ct = (contentType || "").toLowerCase();
  const lower = (name || "").toLowerCase();
  if (ct.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(lower) || lower.includes("screenshot")) {
    return "screenshot";
  }
  if (ct === "application/zip" || lower.endsWith(".zip") || lower.includes("trace")) {
    return "trace";
  }
  if (ct.startsWith("video/") || /\.(webm|mp4)$/i.test(lower)) {
    return "video";
  }
  return "other";
}

function getRunArtifactsDir(projectId: string, runId: string): string {
  return path.join(env.uploadsDir, "external-runs", projectId, runId);
}

export function resolveExternalArtifactPath(
  projectId: string,
  runId: string,
  fileName: string
): string | null {
  if (!fileName || fileName.includes("..") || fileName.includes("/") || fileName.includes("\\")) {
    return null;
  }
  const baseDir = path.resolve(getRunArtifactsDir(projectId, runId));
  const fullPath = path.resolve(baseDir, fileName);
  if (!fullPath.startsWith(baseDir + path.sep) || !fs.existsSync(fullPath)) {
    return null;
  }
  return fullPath;
}

interface IntegrationRow {
  id: string;
  project_id: string;
  enabled: boolean;
  token_hash: string | null;
  token_prefix: string | null;
  github_repo: string | null;
  github_token: string | null;
  auto_create_issues: boolean;
  require_manual_approval: boolean;
  token_rotated_at: string | null;
  last_received_at: string | null;
}

function toConfig(project: ProjectRecord, row: IntegrationRow | null): PlaywrightIntegrationConfig {
  const effectiveRepo = (row?.github_repo || project.repo_url || "").trim() || null;
  const hasProjectGhToken = Boolean(row?.github_token && row.github_token.trim());
  const hasEnvGhToken = Boolean(env.githubToken && env.githubToken.trim());
  return {
    project_id: project.id,
    enabled: row?.enabled ?? false,
    has_token: Boolean(row?.token_hash),
    token_prefix: row?.token_prefix ?? null,
    github_repo: row?.github_repo ?? null,
    effective_github_repo: effectiveRepo,
    auto_create_issues: row?.auto_create_issues ?? false,
    require_manual_approval: row?.require_manual_approval ?? true,
    token_rotated_at: row?.token_rotated_at ? String(row.token_rotated_at) : null,
    last_received_at: row?.last_received_at ? String(row.last_received_at) : null,
    endpoint_url: getIntegrationEndpointUrl(),
    github_token_configured: hasProjectGhToken || hasEnvGhToken,
    has_project_github_token: hasProjectGhToken,
  };
}

export async function getPlaywrightIntegration(
  projectId: string
): Promise<PlaywrightIntegrationConfig | null> {
  const project = await getProjectById(projectId);
  if (!project) return null;
  const { rows } = await pool.query(
    "SELECT * FROM playwright_integrations WHERE project_id = $1",
    [projectId]
  );
  return toConfig(project, (rows[0] as IntegrationRow | undefined) || null);
}

export async function updatePlaywrightIntegration(
  projectId: string,
  patch: {
    enabled?: boolean;
    github_repo?: string | null;
    github_token?: string | null;
    auto_create_issues?: boolean;
    require_manual_approval?: boolean;
  }
): Promise<PlaywrightIntegrationConfig | null> {
  const project = await getProjectById(projectId);
  if (!project) return null;

  const existingRes = await pool.query(
    "SELECT * FROM playwright_integrations WHERE project_id = $1",
    [projectId]
  );
  const existing = (existingRes.rows[0] as IntegrationRow | undefined) || null;

  const enabled = patch.enabled !== undefined ? patch.enabled : existing?.enabled ?? false;
  const githubRepo =
    patch.github_repo !== undefined
      ? patch.github_repo?.trim() || null
      : existing?.github_repo ?? null;
  const githubToken =
    patch.github_token !== undefined
      ? patch.github_token?.trim() || null
      : existing?.github_token ?? null;
  const autoCreateIssues =
    patch.auto_create_issues !== undefined
      ? patch.auto_create_issues
      : existing?.auto_create_issues ?? false;
  const requireManualApproval =
    patch.require_manual_approval !== undefined
      ? patch.require_manual_approval
      : existing?.require_manual_approval ?? true;

  const { rows } = await pool.query(
    `INSERT INTO playwright_integrations (
      project_id, enabled, github_repo, github_token, auto_create_issues, require_manual_approval, updated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, NOW())
    ON CONFLICT (project_id) DO UPDATE SET
      enabled = EXCLUDED.enabled,
      github_repo = EXCLUDED.github_repo,
      github_token = EXCLUDED.github_token,
      auto_create_issues = EXCLUDED.auto_create_issues,
      require_manual_approval = EXCLUDED.require_manual_approval,
      updated_at = NOW()
    RETURNING *`,
    [projectId, enabled, githubRepo, githubToken, autoCreateIssues, requireManualApproval]
  );

  return toConfig(project, rows[0] as IntegrationRow);
}

export async function rotatePlaywrightIntegrationToken(
  projectId: string
): Promise<{ config: PlaywrightIntegrationConfig; token: string } | null> {
  const project = await getProjectById(projectId);
  if (!project) return null;

  const rawToken = `qao_pw_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = hashToken(rawToken);
  const tokenPrefix = `${rawToken.slice(0, 14)}...`;

  const { rows } = await pool.query(
    `INSERT INTO playwright_integrations (
      project_id, enabled, token_hash, token_prefix, token_rotated_at, updated_at
    )
    VALUES ($1, true, $2, $3, NOW(), NOW())
    ON CONFLICT (project_id) DO UPDATE SET
      token_hash = EXCLUDED.token_hash,
      token_prefix = EXCLUDED.token_prefix,
      token_rotated_at = NOW(),
      updated_at = NOW()
    RETURNING *`,
    [projectId, tokenHash, tokenPrefix]
  );

  return { config: toConfig(project, rows[0] as IntegrationRow), token: rawToken };
}

export async function verifyPlaywrightToken(rawToken: string): Promise<{
  integration: IntegrationRow;
  project: ProjectRecord;
  effectiveGithubRepo: string | null;
} | null> {
  if (!rawToken || !rawToken.trim()) return null;
  const tokenHash = hashToken(rawToken.trim());
  const { rows } = await pool.query(
    "SELECT * FROM playwright_integrations WHERE token_hash = $1",
    [tokenHash]
  );
  const integration = rows[0] as IntegrationRow | undefined;
  if (!integration) return null;

  const project = await getProjectById(integration.project_id);
  if (!project) return null;

  const effectiveGithubRepo =
    (integration.github_repo || project.repo_url || "").trim() || null;

  return { integration, project, effectiveGithubRepo };
}

export interface IncomingAttachmentInput {
  name: string;
  contentType?: string;
  path?: string;
  contentBase64?: string;
}

export interface IncomingTestResultInput {
  title: string;
  fullTitle?: string;
  filePath: string;
  line?: number | null;
  browser?: string;
  projectName?: string;
  status: ExternalTestStatus;
  durationMs: number;
  retry?: number;
  expectedResult?: string | null;
  actualResult?: string | null;
  errorMessage?: string | null;
  errorStack?: string | null;
  attachments?: IncomingAttachmentInput[];
}

export interface IncomingExternalRunPayload {
  runKey: string;
  source?: ExternalRunSource;
  status?: string;
  startedAt?: string | null;
  finishedAt?: string | null;
  durationMs?: number;
  environment?: ExternalRunEnvironment;
  tests: IncomingTestResultInput[];
}

function buildGitHubIssueMarkdown(params: {
  project: ProjectRecord;
  runId: string;
  source: string;
  environment: ExternalRunEnvironment;
  test: {
    title: string;
    fullTitle: string;
    filePath: string;
    line: number | null;
    browser: string;
    projectName: string;
    durationMs: number;
    expectedResult: string | null;
    actualResult: string | null;
    errorMessage: string | null;
    errorStack: string | null;
  };
  classificationReason: string;
  attachments: ExternalTestAttachment[];
  fingerprint: string;
}): { title: string; body: string; labels: string[] } {
  const { project, runId, source, environment, test, classificationReason, attachments, fingerprint } =
    params;
  const qaRunUrl = `${env.frontendOrigin}/projects/${project.id}/external-runs?runId=${runId}`;
  const apiBase = getApiBaseUrl();

  const attachmentLines = attachments.map((att) => {
    if (att.storedFileName) {
      const url = `${apiBase}/api/projects/${project.id}/external-runs/${runId}/artifacts/${encodeURIComponent(
        att.storedFileName
      )}`;
      return `- **${att.kind}** (\`${att.name}\`): ${url}`;
    }
    return `- **${att.kind}** (\`${att.name}\`): \`${att.originalPath || "recorded locally"}\``;
  });

  const envLines = [
    `- **Browser / Project**: ${test.browser || test.projectName || "unknown"}${
      test.projectName && test.browser && test.projectName !== test.browser
        ? ` (${test.projectName})`
        : ""
    }`,
    `- **Execution Source**: ${source}`,
    environment.os ? `- **OS**: ${environment.os}` : null,
    environment.nodeVersion ? `- **Node.js**: ${environment.nodeVersion}` : null,
    environment.playwrightVersion ? `- **Playwright**: ${environment.playwrightVersion}` : null,
    environment.branch ? `- **Branch**: \`${environment.branch}\`` : null,
    environment.commitSha ? `- **Commit**: \`${environment.commitSha}\`` : null,
    environment.baseUrl ? `- **Base URL**: ${environment.baseUrl}` : null,
  ].filter((x): x is string => Boolean(x));

  const location = test.line ? `${test.filePath}:${test.line}` : test.filePath;
  const cleanError = stripAnsi(test.errorMessage || "No error message captured.").slice(0, 4000);
  const cleanStack = stripAnsi(test.errorStack || "").slice(0, 6000);

  const bodyParts = [
    `## Automated Playwright Bug Report`,
    ``,
    `| Field | Value |`,
    `| --- | --- |`,
    `| **QA Office Project** | ${project.name} |`,
    `| **Test Name** | ${test.fullTitle} |`,
    `| **Test File** | \`${location}\` |`,
    `| **Duration** | ${test.durationMs}ms |`,
    `| **Triage Classification** | Application Bug (${classificationReason}) |`,
    `| **QA Office Test Run** | [View External Run](${qaRunUrl}) (\`${runId}\`) |`,
    ``,
    `### Expected Result`,
    test.expectedResult || "Test assertions should pass without application errors.",
    ``,
    `### Actual Result`,
    test.actualResult || cleanError.split(/\r?\n/)[0] || "Playwright test failed.",
    ``,
    `### Error Message`,
    "```text",
    cleanError,
    "```",
  ];

  if (cleanStack) {
    bodyParts.push("", "### Stack Trace", "```text", cleanStack, "```");
  }

  bodyParts.push("", "### Browser & Environment", ...envLines);

  if (attachmentLines.length > 0) {
    bodyParts.push("", "### Screenshots & Traces", ...attachmentLines);
  }

  bodyParts.push("", `<!-- qa-office-fingerprint: ${fingerprint} -->`);

  return {
    title: `[Playwright Bug] ${test.title}`.slice(0, 220),
    body: bodyParts.join("\n"),
    labels: [...DEFAULT_ISSUE_LABELS],
  };
}

async function findExistingIssueForFingerprint(params: {
  projectId: string;
  fingerprint: string;
  effectiveGithubRepo: string | null;
  includePendingApproval: boolean;
}): Promise<{
  kind: "created" | "pending_approval";
  issueNumber: number | null;
  issueUrl: string | null;
} | null> {
  const { rows } = await pool.query(
    `SELECT github_issue_status, github_issue_number, github_issue_url
     FROM external_test_results
     WHERE project_id = $1
       AND fingerprint = $2
       AND github_issue_status IN ('created', 'pending_approval')
     ORDER BY CASE github_issue_status WHEN 'created' THEN 0 ELSE 1 END, created_at DESC
     LIMIT 1`,
    [params.projectId, params.fingerprint]
  );

  const existing = rows[0] as
    | {
        github_issue_status: string;
        github_issue_number: number | null;
        github_issue_url: string | null;
      }
    | undefined;

  if (existing?.github_issue_status === "created" && existing.github_issue_number) {
    if (params.effectiveGithubRepo) {
      const stillOpen = await isGitHubIssueOpen(
        params.effectiveGithubRepo,
        existing.github_issue_number
      );
      if (stillOpen !== false) {
        return {
          kind: "created",
          issueNumber: existing.github_issue_number,
          issueUrl: existing.github_issue_url,
        };
      }
    } else {
      return {
        kind: "created",
        issueNumber: existing.github_issue_number,
        issueUrl: existing.github_issue_url,
      };
    }
  }

  if (params.includePendingApproval && existing?.github_issue_status === "pending_approval") {
    return { kind: "pending_approval", issueNumber: null, issueUrl: null };
  }

  // Also check live GitHub open issues for cross-DB duplicate protection
  if (params.effectiveGithubRepo) {
    const remote = await findOpenGitHubIssueByFingerprint(
      params.effectiveGithubRepo,
      params.fingerprint
    );
    if (remote) {
      return {
        kind: "created",
        issueNumber: remote.issueNumber,
        issueUrl: remote.issueUrl,
      };
    }
  }

  return null;
}

export async function ingestExternalPlaywrightRun(
  auth: {
    integration: IntegrationRow;
    project: ProjectRecord;
    effectiveGithubRepo: string | null;
  },
  payload: IncomingExternalRunPayload
): Promise<{
  duplicate: boolean;
  run: ExternalTestRunRecord;
  issuesCreated: number;
  issuesPendingApproval: number;
  issuesDuplicateLinked: number;
}> {
  const { integration, project, effectiveGithubRepo } = auth;

  // Idempotency check: never duplicate an already-received runKey
  const existingRunRes = await pool.query(
    "SELECT * FROM external_test_runs WHERE project_id = $1 AND run_key = $2",
    [project.id, payload.runKey]
  );
  if (existingRunRes.rows[0]) {
    return {
      duplicate: true,
      run: existingRunRes.rows[0] as ExternalTestRunRecord,
      issuesCreated: 0,
      issuesPendingApproval: 0,
      issuesDuplicateLinked: 0,
    };
  }

  // Deduplicate tests by testKey within the same payload (keep last result)
  const dedupedTests = new Map<string, IncomingTestResultInput>();
  for (const t of payload.tests) {
    const fullTitle = (t.fullTitle || t.title).trim();
    const projectName = (t.projectName || t.browser || "").trim();
    const testKey = `${t.filePath.replace(/\\/g, "/")}::${fullTitle}::${projectName}`;
    dedupedTests.set(testKey, t);
  }
  const testsList = Array.from(dedupedTests.entries());

  let passedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let timedOutCount = 0;
  let sumDurationMs = 0;

  for (const [, t] of testsList) {
    sumDurationMs += Math.max(0, Math.round(t.durationMs || 0));
    if (t.status === "passed") passedCount++;
    else if (t.status === "skipped") skippedCount++;
    else if (t.status === "timedOut") timedOutCount++;
    else failedCount++;
  }

  const totalTests = testsList.length;
  const runDurationMs =
    typeof payload.durationMs === "number" && payload.durationMs >= 0
      ? Math.round(payload.durationMs)
      : sumDurationMs;

  const computedStatus =
    payload.status ||
    (timedOutCount > 0 && failedCount === 0
      ? "TIMED_OUT"
      : failedCount > 0 || timedOutCount > 0
      ? "FAILED"
      : "PASSED");

  const insertRunRes = await pool.query(
    `INSERT INTO external_test_runs (
      project_id, run_key, source, status, total_tests,
      passed_count, failed_count, skipped_count, timed_out_count,
      duration_ms, environment, github_repo, started_at, finished_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14)
    ON CONFLICT (project_id, run_key) DO NOTHING
    RETURNING *`,
    [
      project.id,
      payload.runKey,
      payload.source || "cli",
      computedStatus,
      totalTests,
      passedCount,
      failedCount,
      skippedCount,
      timedOutCount,
      runDurationMs,
      JSON.stringify(payload.environment || {}),
      effectiveGithubRepo,
      payload.startedAt || null,
      payload.finishedAt || new Date().toISOString(),
    ]
  );

  // Race-condition safety: if another concurrent request inserted the same run_key first
  if (!insertRunRes.rows[0]) {
    const raced = await pool.query(
      "SELECT * FROM external_test_runs WHERE project_id = $1 AND run_key = $2",
      [project.id, payload.runKey]
    );
    return {
      duplicate: true,
      run: raced.rows[0] as ExternalTestRunRecord,
      issuesCreated: 0,
      issuesPendingApproval: 0,
      issuesDuplicateLinked: 0,
    };
  }

  const run = insertRunRes.rows[0] as ExternalTestRunRecord;
  let issuesCreated = 0;
  let issuesPendingApproval = 0;
  let issuesDuplicateLinked = 0;

  // Track fingerprints handled within this run so multi-browser identical failures don't open duplicate issues
  const inRunFingerprints = new Map<
    string,
    { issueNumber: number | null; issueUrl: string | null }
  >();

  let artifactCounter = 0;

  for (const [testKey, t] of testsList) {
    const fullTitle = (t.fullTitle || t.title).trim();
    const filePath = t.filePath.replace(/\\/g, "/");
    const browser = (t.browser || t.projectName || "").trim();
    const projectName = (t.projectName || t.browser || "").trim();
    const cleanError = t.errorMessage ? stripAnsi(t.errorMessage) : null;
    const cleanStack = t.errorStack ? stripAnsi(t.errorStack) : null;

    // Persist uploaded screenshots / traces safely to disk
    const storedAttachments: ExternalTestAttachment[] = [];
    for (const att of t.attachments || []) {
      const contentType = att.contentType || "application/octet-stream";
      const kind = inferAttachmentKind(att.name, contentType);
      const record: ExternalTestAttachment = {
        name: att.name,
        contentType,
        kind,
        originalPath: att.path,
      };

      if (att.contentBase64) {
        try {
          const buf = Buffer.from(att.contentBase64, "base64");
          if (buf.length > 0 && buf.length <= MAX_ATTACHMENT_BYTES) {
            const dir = getRunArtifactsDir(project.id, run.id);
            fs.mkdirSync(dir, { recursive: true });
            artifactCounter += 1;
            const ext =
              kind === "screenshot"
                ? ".png"
                : kind === "trace"
                ? ".zip"
                : kind === "video"
                ? ".webm"
                : ".bin";
            const safeName = `${artifactCounter}_${sanitizeFileName(att.name, ext)}`;
            const finalName = path.extname(safeName) ? safeName : `${safeName}${ext}`;
            fs.writeFileSync(path.join(dir, finalName), buf);
            record.storedFileName = finalName;
            record.sizeBytes = buf.length;
          }
        } catch {
          // Keep originalPath reference if binary write fails
        }
      }

      storedAttachments.push(record);
    }

    let failureClassification: ExternalTestResultRecord["failure_classification"] = null;
    let classificationReason: string | null = null;
    let classificationConfidence: number | null = null;
    let expectedResult: string | null = t.expectedResult || null;
    let actualResult: string | null = t.actualResult || null;
    let fingerprint: string | null = null;

    let githubIssueStatus: ExternalGitHubIssueStatus = "none";
    let githubIssueNumber: number | null = null;
    let githubIssueUrl: string | null = null;
    let githubIssueTitle: string | null = null;
    let githubIssueBody: string | null = null;
    let githubIssueLabels: string[] = [];
    let githubIssueError: string | null = null;

    const isFailure =
      t.status === "failed" || t.status === "timedOut" || t.status === "interrupted";

    if (isFailure) {
      const classified = await classifyTestFailure({
        title: t.title,
        fullTitle,
        filePath,
        status: t.status,
        errorMessage: cleanError,
        errorStack: cleanStack,
        expectedResult,
        actualResult,
        projectId: project.id,
      });

      failureClassification = classified.classification;
      classificationReason = classified.reason;
      classificationConfidence = classified.confidence;
      expectedResult = classified.expectedResult;
      actualResult = classified.actualResult;
      fingerprint = computeFailureFingerprint(filePath, fullTitle, cleanError);

      if (failureClassification !== "application_bug") {
        // Never create GitHub issues for test script, environment, or infrastructure errors
        githubIssueStatus = "skipped";
      } else {
        const draft = buildGitHubIssueMarkdown({
          project,
          runId: run.id,
          source: payload.source || "cli",
          environment: payload.environment || {},
          test: {
            title: t.title,
            fullTitle,
            filePath,
            line: t.line ?? null,
            browser,
            projectName,
            durationMs: Math.max(0, Math.round(t.durationMs || 0)),
            expectedResult,
            actualResult,
            errorMessage: cleanError,
            errorStack: cleanStack,
          },
          classificationReason,
          attachments: storedAttachments,
          fingerprint,
        });

        githubIssueTitle = draft.title;
        githubIssueBody = draft.body;
        githubIssueLabels = draft.labels;

        const existingInRun = inRunFingerprints.get(fingerprint);
        const existingInDbOrGh = existingInRun
          ? {
              kind: "created" as const,
              issueNumber: existingInRun.issueNumber,
              issueUrl: existingInRun.issueUrl,
            }
          : await findExistingIssueForFingerprint({
              projectId: project.id,
              fingerprint,
              effectiveGithubRepo,
              includePendingApproval: true,
            });

        if (existingInDbOrGh) {
          githubIssueStatus = "duplicate_linked";
          githubIssueNumber = existingInDbOrGh.issueNumber;
          githubIssueUrl = existingInDbOrGh.issueUrl;
          issuesDuplicateLinked++;
        } else if (integration.auto_create_issues) {
          if (integration.require_manual_approval) {
            githubIssueStatus = "pending_approval";
            inRunFingerprints.set(fingerprint, { issueNumber: null, issueUrl: null });
            issuesPendingApproval++;
          } else {
            try {
              const created = await createGitHubIssue({
                repoUrlOrSlug: effectiveGithubRepo,
                title: draft.title,
                body: draft.body,
                labels: draft.labels,
                overrideToken: integration.github_token || undefined,
              });
              githubIssueStatus = "created";
              githubIssueNumber = created.issueNumber;
              githubIssueUrl = created.issueUrl;
              inRunFingerprints.set(fingerprint, {
                issueNumber: created.issueNumber,
                issueUrl: created.issueUrl,
              });
              issuesCreated++;
            } catch (err) {
              githubIssueStatus = "failed";
              githubIssueError = err instanceof Error ? err.message : String(err);
            }
          }
        }
      }
    }

    await pool.query(
      `INSERT INTO external_test_results (
        run_id, project_id, test_key, title, full_title, file_path, line,
        browser, project_name, status, duration_ms, retry,
        expected_result, actual_result, error_message, error_stack,
        attachments, failure_classification, classification_reason, classification_confidence,
        fingerprint, github_issue_status, github_issue_number, github_issue_url,
        github_issue_title, github_issue_body, github_issue_labels, github_issue_error
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12,
        $13, $14, $15, $16,
        $17::jsonb, $18, $19, $20,
        $21, $22, $23, $24,
        $25, $26, $27::jsonb, $28
      )
      ON CONFLICT (run_id, test_key) DO NOTHING`,
      [
        run.id,
        project.id,
        testKey,
        t.title,
        fullTitle,
        filePath,
        t.line ?? null,
        browser,
        projectName,
        t.status,
        Math.max(0, Math.round(t.durationMs || 0)),
        Math.max(0, Math.round(t.retry || 0)),
        expectedResult,
        actualResult,
        cleanError,
        cleanStack,
        JSON.stringify(storedAttachments),
        failureClassification,
        classificationReason,
        classificationConfidence,
        fingerprint,
        githubIssueStatus,
        githubIssueNumber,
        githubIssueUrl,
        githubIssueTitle,
        githubIssueBody,
        JSON.stringify(githubIssueLabels),
        githubIssueError,
      ]
    );
  }

  await pool.query(
    "UPDATE playwright_integrations SET last_received_at = NOW(), updated_at = NOW() WHERE project_id = $1",
    [project.id]
  );

  return {
    duplicate: false,
    run,
    issuesCreated,
    issuesPendingApproval,
    issuesDuplicateLinked,
  };
}

export async function listExternalRuns(projectId: string): Promise<{
  summary: {
    totalRuns: number;
    totalTests: number;
    passed: number;
    failed: number;
    skipped: number;
    timedOut: number;
    passRate: number;
    avgDurationMs: number;
    issuesCreated: number;
    issuesPendingApproval: number;
  };
  runs: ExternalTestRunRecord[];
}> {
  const [aggRes, issueAggRes, runsRes] = await Promise.all([
    pool.query(
      `SELECT
        COUNT(*)::int AS total_runs,
        COALESCE(SUM(total_tests), 0)::int AS total_tests,
        COALESCE(SUM(passed_count), 0)::int AS passed,
        COALESCE(SUM(failed_count), 0)::int AS failed,
        COALESCE(SUM(skipped_count), 0)::int AS skipped,
        COALESCE(SUM(timed_out_count), 0)::int AS timed_out,
        COALESCE(AVG(duration_ms), 0)::int AS avg_duration_ms
       FROM external_test_runs
       WHERE project_id = $1`,
      [projectId]
    ),
    pool.query(
      `SELECT
        COUNT(*) FILTER (WHERE github_issue_status = 'created')::int AS issues_created,
        COUNT(*) FILTER (WHERE github_issue_status = 'pending_approval')::int AS issues_pending
       FROM external_test_results
       WHERE project_id = $1`,
      [projectId]
    ),
    pool.query(
      `SELECT
        r.*,
        COALESCE((SELECT COUNT(*)::int FROM external_test_results tr WHERE tr.run_id = r.id AND tr.github_issue_status = 'created'), 0) AS issues_created_count,
        COALESCE((SELECT COUNT(*)::int FROM external_test_results tr WHERE tr.run_id = r.id AND tr.github_issue_status = 'pending_approval'), 0) AS issues_pending_count
       FROM external_test_runs r
       WHERE r.project_id = $1
       ORDER BY r.created_at DESC
       LIMIT 50`,
      [projectId]
    ),
  ]);

  const agg = aggRes.rows[0] || {};
  const issueAgg = issueAggRes.rows[0] || {};
  const totalTests = Number(agg.total_tests || 0);
  const passed = Number(agg.passed || 0);
  const passRate = totalTests > 0 ? Math.round((passed / totalTests) * 1000) / 10 : 0;

  return {
    summary: {
      totalRuns: Number(agg.total_runs || 0),
      totalTests,
      passed,
      failed: Number(agg.failed || 0),
      skipped: Number(agg.skipped || 0),
      timedOut: Number(agg.timed_out || 0),
      passRate,
      avgDurationMs: Number(agg.avg_duration_ms || 0),
      issuesCreated: Number(issueAgg.issues_created || 0),
      issuesPendingApproval: Number(issueAgg.issues_pending || 0),
    },
    runs: runsRes.rows as ExternalTestRunRecord[],
  };
}

export async function getExternalRunDetail(
  projectId: string,
  runId: string
): Promise<{ run: ExternalTestRunRecord; results: ExternalTestResultRecord[] } | null> {
  const { rows: runRows } = await pool.query(
    "SELECT * FROM external_test_runs WHERE id = $1 AND project_id = $2",
    [runId, projectId]
  );
  if (!runRows[0]) return null;

  const { rows: resultRows } = await pool.query(
    `SELECT * FROM external_test_results
     WHERE run_id = $1 AND project_id = $2
     ORDER BY
       CASE status
         WHEN 'failed' THEN 0
         WHEN 'timedOut' THEN 1
         WHEN 'interrupted' THEN 2
         WHEN 'skipped' THEN 3
         ELSE 4
       END,
       created_at ASC`,
    [runId, projectId]
  );

  return {
    run: runRows[0] as ExternalTestRunRecord,
    results: resultRows as ExternalTestResultRecord[],
  };
}

export async function approveAndCreateExternalIssue(
  projectId: string,
  runId: string,
  resultId: string,
  overrideToken?: string
): Promise<{
  result: ExternalTestResultRecord;
  duplicate: boolean;
}> {
  const { rows } = await pool.query(
    "SELECT * FROM external_test_results WHERE id = $1 AND run_id = $2 AND project_id = $3",
    [resultId, runId, projectId]
  );
  const record = rows[0] as ExternalTestResultRecord | undefined;
  if (!record) throw new Error("External test result not found");

  if (record.status === "passed" || record.status === "skipped") {
    throw new Error("Cannot create a GitHub issue for a passed or skipped test.");
  }

  if (record.github_issue_status === "created" && record.github_issue_url) {
    return { result: record, duplicate: true };
  }

  const config = await getPlaywrightIntegration(projectId);
  if (!config) throw new Error("Project not found");

  const integrationRowRes = await pool.query(
    "SELECT github_token FROM playwright_integrations WHERE project_id = $1",
    [projectId]
  );
  const projectGhToken = (integrationRowRes.rows[0]?.github_token as string | null) || undefined;
  const effectiveToken = overrideToken || projectGhToken;

  const effectiveRepo = config.effective_github_repo;
  if (!effectiveRepo) {
    throw new Error("Configure a GitHub repository in Project Settings before creating issues.");
  }

  // Re-check for duplicate open issue before calling GitHub API
  if (record.fingerprint) {
    const existing = await findExistingIssueForFingerprint({
      projectId,
      fingerprint: record.fingerprint,
      effectiveGithubRepo: effectiveRepo,
      includePendingApproval: false,
    });
    if (existing && existing.kind === "created" && existing.issueNumber) {
      const { rows: updated } = await pool.query(
        `UPDATE external_test_results
         SET github_issue_status = 'duplicate_linked',
             github_issue_number = $2,
             github_issue_url = $3,
             github_issue_error = NULL
         WHERE id = $1
         RETURNING *`,
        [resultId, existing.issueNumber, existing.issueUrl]
      );
      return { result: updated[0] as ExternalTestResultRecord, duplicate: true };
    }
  }

  const title = record.github_issue_title || `[Playwright Bug] ${record.title}`;
  const body =
    record.github_issue_body ||
    `Automated Playwright failure in \`${record.file_path}\` (${record.full_title}).\n\n\`\`\`\n${
      record.error_message || ""
    }\n\`\`\``;
  const labels =
    Array.isArray(record.github_issue_labels) && record.github_issue_labels.length > 0
      ? record.github_issue_labels
      : [...DEFAULT_ISSUE_LABELS];

  try {
    const created = await createGitHubIssue({
      repoUrlOrSlug: effectiveRepo,
      title,
      body,
      labels,
      overrideToken: effectiveToken,
    });

    const { rows: updated } = await pool.query(
      `UPDATE external_test_results
       SET github_issue_status = 'created',
           github_issue_number = $2,
           github_issue_url = $3,
           github_issue_error = NULL
       WHERE id = $1
       RETURNING *`,
      [resultId, created.issueNumber, created.issueUrl]
    );
    return { result: updated[0] as ExternalTestResultRecord, duplicate: false };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await pool.query(
      `UPDATE external_test_results
       SET github_issue_status = 'failed',
           github_issue_error = $2
       WHERE id = $1`,
      [resultId, msg]
    );
    throw err;
  }
}

export async function rejectExternalIssue(
  projectId: string,
  runId: string,
  resultId: string
): Promise<ExternalTestResultRecord | null> {
  const { rows } = await pool.query(
    `UPDATE external_test_results
     SET github_issue_status = 'rejected'
     WHERE id = $1 AND run_id = $2 AND project_id = $3
     RETURNING *`,
    [resultId, runId, projectId]
  );
  return (rows[0] as ExternalTestResultRecord) || null;
}
