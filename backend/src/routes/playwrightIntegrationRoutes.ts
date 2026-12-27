import { Router, type Request } from "express";
import { z } from "zod";
import {
  ingestExternalPlaywrightRun,
  verifyPlaywrightToken,
} from "../services/externalRunsService.js";

const router = Router();

function extractIntegrationToken(req: Request): string {
  const authHeader = req.headers.authorization || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }
  const alt = req.headers["x-qa-office-token"];
  return typeof alt === "string" ? alt.trim() : "";
}

const attachmentSchema = z.object({
  name: z.string().min(1).max(300),
  contentType: z.string().max(150).optional(),
  path: z.string().max(1000).optional(),
  contentBase64: z.string().max(8_000_000).optional(),
});

const testResultSchema = z.object({
  title: z.string().min(1).max(500),
  fullTitle: z.string().max(1000).optional(),
  filePath: z.string().min(1).max(1000),
  line: z.number().int().nonnegative().nullable().optional(),
  browser: z.string().max(120).optional(),
  projectName: z.string().max(120).optional(),
  status: z.enum(["passed", "failed", "skipped", "timedOut", "interrupted"]),
  durationMs: z.number().nonnegative().default(0),
  retry: z.number().int().nonnegative().optional(),
  expectedResult: z.string().max(2000).nullable().optional(),
  actualResult: z.string().max(2000).nullable().optional(),
  errorMessage: z.string().max(20000).nullable().optional(),
  errorStack: z.string().max(40000).nullable().optional(),
  attachments: z.array(attachmentSchema).max(20).optional(),
});

const ingestRunSchema = z.object({
  runKey: z.string().min(4).max(200),
  source: z.enum(["vscode", "cli", "ci", "mcp", "unknown"]).default("cli"),
  status: z.string().max(40).optional(),
  startedAt: z.string().max(64).nullable().optional(),
  finishedAt: z.string().max(64).nullable().optional(),
  durationMs: z.number().nonnegative().optional(),
  environment: z
    .object({
      os: z.string().max(200).optional(),
      nodeVersion: z.string().max(64).optional(),
      playwrightVersion: z.string().max(64).optional(),
      branch: z.string().max(200).optional(),
      commitSha: z.string().max(64).optional(),
      ci: z.boolean().optional(),
      command: z.string().max(500).optional(),
      projects: z.array(z.string().max(120)).max(30).optional(),
      baseUrl: z.string().max(500).optional(),
    })
    .optional(),
  tests: z.array(testResultSchema).max(5000),
});

// Verify integration token & connectivity from external Playwright projects
router.get("/ping", async (req, res, next) => {
  try {
    const token = extractIntegrationToken(req);
    const auth = await verifyPlaywrightToken(token);
    if (!auth) {
      res.status(401).json({ error: "Invalid or missing Playwright integration token." });
      return;
    }

    res.json({
      ok: true,
      projectId: auth.project.id,
      projectName: auth.project.name,
      enabled: auth.integration.enabled,
      githubRepo: auth.effectiveGithubRepo,
      autoCreateIssues: auth.integration.auto_create_issues,
      requireManualApproval: auth.integration.require_manual_approval,
    });
  } catch (err) {
    next(err);
  }
});

// Receive Playwright execution results from external projects (VS Code Test Explorer or CLI)
router.post("/runs", async (req, res, next) => {
  try {
    const token = extractIntegrationToken(req);
    const auth = await verifyPlaywrightToken(token);
    if (!auth) {
      res.status(401).json({ error: "Invalid or missing Playwright integration token." });
      return;
    }

    if (!auth.integration.enabled) {
      res.status(403).json({
        error: "Playwright integration is currently disabled for this QA Office project.",
      });
      return;
    }

    const parsed = ingestRunSchema.parse(req.body);
    const outcome = await ingestExternalPlaywrightRun(auth, parsed);

    res.status(outcome.duplicate ? 200 : 201).json({
      received: true,
      duplicate: outcome.duplicate,
      runId: outcome.run.id,
      projectId: auth.project.id,
      projectName: auth.project.name,
      summary: {
        status: outcome.run.status,
        total: outcome.run.total_tests,
        passed: outcome.run.passed_count,
        failed: outcome.run.failed_count,
        skipped: outcome.run.skipped_count,
        timedOut: outcome.run.timed_out_count,
        durationMs: outcome.run.duration_ms,
      },
      issuesCreated: outcome.issuesCreated,
      issuesPendingApproval: outcome.issuesPendingApproval,
      issuesDuplicateLinked: outcome.issuesDuplicateLinked,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
