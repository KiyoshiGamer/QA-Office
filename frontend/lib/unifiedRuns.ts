import type {
  ExternalTestResultRecord,
  ExternalTestRunRecord,
  TestRunRecord,
} from "./api";

export type UnifiedRunOrigin = "local" | "external";

export type UnifiedRunSource =
  | "local"
  | "cli"
  | "vscode"
  | "mcp"
  | "ci"
  | "unknown";

export type UnifiedRunStatus = "passed" | "failed" | "timed_out" | "interrupted";

export type UnifiedFailureCategory =
  | "Application Bug"
  | "Test Automation Bug"
  | "Environment Bug"
  | "Inconclusive";

export interface UnifiedRunSummary {
  id: string;
  shortId: string;
  origin: UnifiedRunOrigin;
  source: UnifiedRunSource;
  sourceLabel: string;
  status: UnifiedRunStatus;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  durationMs: number;
  createdAt: string;
  issuesCreated: number;
  issuesPending: number;
  branch?: string;
}

export function formatShortRunId(id: string): string {
  return `#${id.replace(/-/g, "").slice(0, 8)}`;
}

export function formatDuration(ms: number): string {
  if (!ms || ms < 0) return "0ms";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60_000);
  const secs = Math.round((ms % 60_000) / 1000);
  return `${mins}m ${secs}s`;
}

export function getSourceMeta(source: UnifiedRunSource): {
  label: string;
  className: string;
} {
  switch (source) {
    case "local":
      return {
        label: "Local",
        className:
          "bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800",
      };
    case "cli":
      return {
        label: "Playwright CLI",
        className:
          "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20",
      };
    case "vscode":
      return {
        label: "VS Code Extension",
        className:
          "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20",
      };
    case "mcp":
      return {
        label: "MCP",
        className:
          "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
      };
    case "ci":
      return {
        label: "CI",
        className:
          "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20",
      };
    default:
      return {
        label: "External",
        className:
          "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800",
      };
  }
}

export function mergeUnifiedRuns(
  localRuns: TestRunRecord[],
  externalRuns: ExternalTestRunRecord[]
): UnifiedRunSummary[] {
  const seenIds = new Set<string>();
  const merged: UnifiedRunSummary[] = [];

  for (const run of externalRuns) {
    if (seenIds.has(run.id)) continue;
    seenIds.add(run.id);
    const failedTotal = (run.failed_count || 0) + (run.timed_out_count || 0);
    const src: UnifiedRunSource =
      run.source === "vscode" ||
      run.source === "cli" ||
      run.source === "ci" ||
      run.source === "mcp"
        ? run.source
        : "unknown";
    const status: UnifiedRunStatus =
      run.status === "TIMED_OUT" || (run.timed_out_count > 0 && run.failed_count === 0)
        ? "timed_out"
        : run.status === "INTERRUPTED"
        ? "interrupted"
        : failedTotal > 0
        ? "failed"
        : "passed";

    merged.push({
      id: run.id,
      shortId: formatShortRunId(run.id),
      origin: "external",
      source: src,
      sourceLabel: getSourceMeta(src).label,
      status,
      total: run.total_tests || 0,
      passed: run.passed_count || 0,
      failed: failedTotal,
      skipped: run.skipped_count || 0,
      durationMs: run.duration_ms || 0,
      createdAt: run.created_at,
      issuesCreated: run.issues_created_count || 0,
      issuesPending: run.issues_pending_count || 0,
      branch: run.environment?.branch,
    });
  }

  for (const run of localRuns) {
    if (seenIds.has(run.id)) continue;
    seenIds.add(run.id);
    const skipped = Math.max(0, (run.total_tests || 0) - (run.passed_count || 0) - (run.failed_count || 0));
    const isMcp = /mcp/i.test(run.execution_mode || "") || /mcp/i.test(run.execution_log || "");
    const src: UnifiedRunSource = isMcp ? "mcp" : "local";

    merged.push({
      id: run.id,
      shortId: formatShortRunId(run.id),
      origin: "local",
      source: src,
      sourceLabel: getSourceMeta(src).label,
      status: run.failed_count > 0 ? "failed" : "passed",
      total: run.total_tests || 0,
      passed: run.passed_count || 0,
      failed: run.failed_count || 0,
      skipped,
      durationMs: run.duration_ms || 0,
      createdAt: run.created_at,
      issuesCreated: 0,
      issuesPending: 0,
    });
  }

  return merged.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function mapFailureCategory(
  raw: string | null | undefined,
  confidence?: number | null
): UnifiedFailureCategory {
  if (confidence !== undefined && confidence !== null && confidence < 0.55) {
    return "Inconclusive";
  }
  switch (raw) {
    case "application_bug":
      return "Application Bug";
    case "test_script_error":
    case "automation_defect":
      return "Test Automation Bug";
    case "environment_issue":
    case "infrastructure_failure":
      return "Environment Bug";
    default:
      return "Inconclusive";
  }
}

export function getFailureCategoryStyle(category: UnifiedFailureCategory): string {
  switch (category) {
    case "Application Bug":
      return "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25";
    case "Test Automation Bug":
      return "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25";
    case "Environment Bug":
      return "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25";
    case "Inconclusive":
      return "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/25";
  }
}

export function getSuggestedInvestigation(
  category: UnifiedFailureCategory,
  result: Pick<ExternalTestResultRecord, "file_path" | "line" | "error_message">
): string {
  const location = result.line ? `${result.file_path}:${result.line}` : result.file_path;
  switch (category) {
    case "Application Bug":
      return `Inspect the UI component and API response exercised by ${location}. Compare the rendered state in the failure screenshot against the expected assertion.`;
    case "Test Automation Bug":
      return `Review locator definitions, page object properties, and test assertions in ${location}. Fix the test script before filing an application bug.`;
    case "Environment Bug":
      return `Verify the target application server, test database, and browser runtime are healthy and reachable, then re-run ${location}.`;
    case "Inconclusive":
      return `Review the screenshot, error trace, and application logs around ${location} to determine whether the defect is in the app or test setup.`;
  }
}
