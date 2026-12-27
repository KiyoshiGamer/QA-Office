"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  ExternalLink,
  GitBranch,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Paperclip,
  Search,
  Send,
  X,
  XCircle,
} from "lucide-react";
import {
  qaApi,
  type ExternalTestResultRecord,
  type ExternalTestRunRecord,
  type PlaywrightIntegrationConfig,
  type TestRunRecord,
} from "../../../../../lib/api";
import {
  formatDuration,
  formatShortRunId,
  getFailureCategoryStyle,
  getSourceMeta,
  getSuggestedInvestigation,
  mapFailureCategory,
  type UnifiedFailureCategory,
  type UnifiedRunSource,
} from "../../../../../lib/unifiedRuns";
import { useProjectWorkspace } from "../../../../../components/ProjectWorkspaceContext";

interface NormalizedTestCase {
  id: string;
  origin: "local" | "external";
  title: string;
  suite: string | null;
  filePath: string;
  line: number | null;
  browser: string;
  status: "passed" | "failed" | "skipped" | "timedOut" | "interrupted";
  durationMs: number;
  classification: UnifiedFailureCategory | null;
  explanation: string | null;
  suggestedInvestigation: string | null;
  expectedResult: string | null;
  actualResult: string | null;
  errorMessage: string | null;
  errorStack: string | null;
  screenshots: Array<{ name: string; url: string }>;
  traces: Array<{ name: string; url: string }>;
  githubIssueStatus: ExternalTestResultRecord["github_issue_status"];
  githubIssueNumber: number | null;
  githubIssueUrl: string | null;
  githubIssueTitle: string | null;
  githubIssueBody: string | null;
  githubIssueLabels: string[];
  githubIssueError: string | null;
}

function extractSuite(fullTitle: string, title: string): string | null {
  if (!fullTitle || fullTitle === title) return null;
  const parts = fullTitle
    .split(" > ")
    .map((p) => p.trim())
    .filter((p) => p && p !== title && !/\.(spec|test)\.(ts|js|tsx|jsx)$/i.test(p));
  return parts.length ? parts.join(" › ") : null;
}

export default function ExecutionDetailsPage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const runId = typeof params?.runId === "string" ? params.runId : "";
  const { projectId, bundle } = useProjectWorkspace();

  const [externalRun, setExternalRun] = useState<ExternalTestRunRecord | null>(null);
  const [externalResults, setExternalResults] = useState<ExternalTestResultRecord[]>([]);
  const [integration, setIntegration] = useState<PlaywrightIntegrationConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [statusFilter, setStatusFilter] = useState<"all" | "failed" | "passed" | "skipped">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [debugOpenRows, setDebugOpenRows] = useState<Record<string, boolean>>({});
  const [showEnvironment, setShowEnvironment] = useState(false);

  // Review Failure modal state
  const [reviewItem, setReviewItem] = useState<NormalizedTestCase | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [quickGithubToken, setQuickGithubToken] = useState("");
  const [savingToken, setSavingToken] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; title: string } | null>(null);

  const localRun: TestRunRecord | null = useMemo(() => {
    if (!bundle || !runId) return null;
    const list = bundle.testRuns?.length
      ? bundle.testRuns
      : bundle.latestRun
      ? [bundle.latestRun]
      : [];
    return list.find((r) => r.id === runId) || null;
  }, [bundle, runId]);

  const loadExternal = useCallback(async () => {
    if (!projectId || !runId) return;
    try {
      const [detail, intData] = await Promise.all([
        qaApi.getExternalRunDetail(projectId, runId),
        qaApi.getPlaywrightIntegration(projectId).catch(() => null),
      ]);
      setExternalRun(detail.run);
      setExternalResults(detail.results);
      if (intData) setIntegration(intData.integration);
      setNotFound(false);
    } catch {
      setExternalRun(null);
      setExternalResults([]);
    }
  }, [projectId, runId]);

  useEffect(() => {
    if (!projectId || !runId) return;
    let active = true;
    Promise.all([
      qaApi.getExternalRunDetail(projectId, runId).catch(() => null),
      qaApi.getPlaywrightIntegration(projectId).catch(() => null),
    ])
      .then(([detail, intData]) => {
        if (!active) return;
        if (detail) {
          setExternalRun(detail.run);
          setExternalResults(detail.results);
          setNotFound(false);
        } else if (!localRun) {
          setNotFound(true);
        }
        if (intData) setIntegration(intData.integration);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, runId, localRun]);

  // Normalize tests from whichever origin matched
  const normalizedTests: NormalizedTestCase[] = useMemo(() => {
    if (externalRun) {
      return externalResults.map((r) => {
        const isFail =
          r.status === "failed" || r.status === "timedOut" || r.status === "interrupted";
        const category = isFail
          ? mapFailureCategory(r.failure_classification, r.classification_confidence)
          : null;
        const screenshots = (r.attachments || [])
          .filter((a) => a.kind === "screenshot" && a.storedFileName)
          .map((a) => ({
            name: a.name,
            url: qaApi.externalArtifactUrl(projectId, externalRun.id, a.storedFileName!),
          }));
        const traces = (r.attachments || [])
          .filter((a) => a.kind !== "screenshot" && a.storedFileName)
          .map((a) => ({
            name: a.name,
            url: qaApi.externalArtifactUrl(projectId, externalRun.id, a.storedFileName!),
          }));

        return {
          id: r.id,
          origin: "external",
          title: r.title,
          suite: extractSuite(r.full_title, r.title),
          filePath: r.file_path,
          line: r.line,
          browser: r.browser || r.project_name || "chromium",
          status: r.status,
          durationMs: r.duration_ms,
          classification: category,
          explanation: isFail ? r.classification_reason || "Test assertion failed." : null,
          suggestedInvestigation:
            isFail && category ? getSuggestedInvestigation(category, r) : null,
          expectedResult: r.expected_result,
          actualResult: r.actual_result,
          errorMessage: r.error_message,
          errorStack: r.error_stack,
          screenshots,
          traces,
          githubIssueStatus: r.github_issue_status,
          githubIssueNumber: r.github_issue_number,
          githubIssueUrl: r.github_issue_url,
          githubIssueTitle: r.github_issue_title,
          githubIssueBody: r.github_issue_body,
          githubIssueLabels: r.github_issue_labels || [],
          githubIssueError: r.github_issue_error,
        };
      });
    }

    if (localRun) {
      const localScreenshots = (localRun.artifacts || [])
        .filter((a) => a.kind === "screenshot")
        .map((a) => ({ name: a.name, url: qaApi.artifactUrl(projectId, a.relativePath) }));
      const localTraces = (localRun.artifacts || [])
        .filter((a) => a.kind !== "screenshot")
        .map((a) => ({ name: a.name, url: qaApi.artifactUrl(projectId, a.relativePath) }));

      return (localRun.results || []).map((r, idx) => {
        const isFail = r.status !== "passed";
        const inv = (localRun.investigations || []).find(
          (i) => i.scriptFileName === r.scriptFileName
        );
        const category = isFail
          ? mapFailureCategory(inv?.category || r.failureCategory)
          : null;

        return {
          id: `${localRun.id}-${idx}`,
          origin: "local",
          title: r.testTitle,
          suite: null,
          filePath: r.scriptFileName,
          line: null,
          browser: "chromium",
          status: r.status === "passed" ? "passed" : "failed",
          durationMs: r.durationMs,
          classification: category,
          explanation: isFail ? inv?.rootCause || r.errorMessage || "Test failed." : null,
          suggestedInvestigation: isFail ? inv?.suggestedFix || null : null,
          expectedResult: null,
          actualResult: null,
          errorMessage: r.errorMessage || null,
          errorStack: null,
          screenshots: isFail ? localScreenshots : [],
          traces: isFail ? localTraces : [],
          githubIssueStatus: "none",
          githubIssueNumber: null,
          githubIssueUrl: null,
          githubIssueTitle: null,
          githubIssueBody: null,
          githubIssueLabels: [],
          githubIssueError: null,
        };
      });
    }

    return [];
  }, [externalRun, externalResults, localRun, projectId]);

  const counts = useMemo(() => {
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    for (const t of normalizedTests) {
      if (t.status === "passed") passed++;
      else if (t.status === "skipped") skipped++;
      else failed++;
    }
    return { all: normalizedTests.length, passed, failed, skipped };
  }, [normalizedTests]);

  const filteredTests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return normalizedTests.filter((t) => {
      if (statusFilter === "passed" && t.status !== "passed") return false;
      if (statusFilter === "skipped" && t.status !== "skipped") return false;
      if (
        statusFilter === "failed" &&
        t.status !== "failed" &&
        t.status !== "timedOut" &&
        t.status !== "interrupted"
      ) {
        return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.suite || "").toLowerCase().includes(q) ||
        t.filePath.toLowerCase().includes(q) ||
        (t.errorMessage || "").toLowerCase().includes(q)
      );
    });
  }, [normalizedTests, statusFilter, searchQuery]);

  const handleSaveInlineToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickGithubToken.trim()) return;
    setSavingToken(true);
    setReviewError(null);
    try {
      const { integration: updated } = await qaApi.updatePlaywrightIntegration(projectId, {
        github_token: quickGithubToken.trim(),
      });
      setIntegration(updated);
      setQuickGithubToken("");
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingToken(false);
    }
  };

  const handleCreateGitHubIssue = async (item: NormalizedTestCase) => {
    if (!externalRun) return;
    setReviewBusy(true);
    setReviewError(null);
    try {
      await qaApi.approveExternalIssue(projectId, externalRun.id, item.id);
      await loadExternal();
      setReviewItem(null);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : String(err));
    } finally {
      setReviewBusy(false);
    }
  };

  const handleDismissIssue = async (item: NormalizedTestCase) => {
    if (!externalRun) return;
    setReviewBusy(true);
    setReviewError(null);
    try {
      await qaApi.rejectExternalIssue(projectId, externalRun.id, item.id);
      await loadExternal();
      setReviewItem(null);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : String(err));
    } finally {
      setReviewBusy(false);
    }
  };

  if (loading && !localRun && !externalRun) {
    return (
      <div className="py-20 flex items-center justify-center gap-2 text-xs text-zinc-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading execution details...</span>
      </div>
    );
  }

  if (notFound || (!externalRun && !localRun)) {
    return (
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-12 text-center space-y-3">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Execution not found
        </h2>
        <p className="text-xs text-zinc-500">
          This test run may have been deleted or belongs to another project.
        </p>
        <Link
          href={`/projects/${projectId}/runs`}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black text-xs font-medium"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Test Runs</span>
        </Link>
      </div>
    );
  }

  const source: UnifiedRunSource = externalRun
    ? (externalRun.source as UnifiedRunSource)
    : /mcp/i.test(localRun?.execution_mode || "")
    ? "mcp"
    : "local";
  const srcMeta = getSourceMeta(source);
  const totalTests = externalRun ? externalRun.total_tests : localRun?.total_tests || 0;
  const passedCount = externalRun ? externalRun.passed_count : localRun?.passed_count || 0;
  const failedCount = externalRun
    ? externalRun.failed_count + externalRun.timed_out_count
    : localRun?.failed_count || 0;
  const skippedCount = externalRun
    ? externalRun.skipped_count
    : Math.max(0, totalTests - passedCount - failedCount);
  const durationMs = externalRun ? externalRun.duration_ms : localRun?.duration_ms || 0;
  const createdAt = externalRun ? externalRun.created_at : localRun?.created_at || "";
  const passRate = totalTests > 0 ? Math.round((passedCount / totalTests) * 1000) / 10 : 0;
  const allPassed = failedCount === 0;

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Header */}
      <div className="space-y-3">
        <Link
          href={`/projects/${projectId}/runs`}
          className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Test Runs</span>
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 font-mono">
              Run {formatShortRunId(runId)}
            </h1>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                allPassed
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
              }`}
            >
              {allPassed ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <XCircle className="w-3.5 h-3.5" />
              )}
              <span>{allPassed ? "Passed" : "Failed"}</span>
            </span>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-medium ${srcMeta.className}`}
            >
              {srcMeta.label}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>{new Date(createdAt).toLocaleString()}</span>
            </span>
            <span className="font-mono">{formatDuration(durationMs)}</span>
          </div>
        </div>
      </div>

      {/* Execution Summary Strip */}
      <section className="rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#0a0a0a] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <span className="text-zinc-500">Pass Rate</span>
              <div className="font-mono font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                {passRate}%
              </div>
            </div>
            <div>
              <span className="text-zinc-500">Passed</span>
              <div className="font-mono font-semibold text-sm text-emerald-600 dark:text-emerald-400">
                {passedCount}
              </div>
            </div>
            <div>
              <span className="text-zinc-500">Failed</span>
              <div className="font-mono font-semibold text-sm text-rose-600 dark:text-rose-400">
                {failedCount}
              </div>
            </div>
            <div>
              <span className="text-zinc-500">Skipped</span>
              <div className="font-mono font-semibold text-sm text-zinc-600 dark:text-zinc-400">
                {skippedCount}
              </div>
            </div>
          </div>

          {externalRun && (
            <button
              type="button"
              onClick={() => setShowEnvironment((v) => !v)}
              className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-2"
            >
              {showEnvironment ? "Hide environment" : "Environment details"}
            </button>
          )}
        </div>

        <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden flex">
          {totalTests > 0 && (
            <>
              <div
                className="h-full bg-emerald-500"
                style={{ width: `${(passedCount / totalTests) * 100}%` }}
              />
              <div
                className="h-full bg-rose-500"
                style={{ width: `${(failedCount / totalTests) * 100}%` }}
              />
            </>
          )}
        </div>

        {showEnvironment && externalRun && (
          <div className="pt-2 border-t border-zinc-200/70 dark:border-zinc-800/70 flex flex-wrap gap-x-5 gap-y-1 text-[11px] font-mono text-zinc-500">
            {externalRun.environment?.branch && (
              <span className="inline-flex items-center gap-1">
                <GitBranch className="w-3 h-3" />
                {externalRun.environment.branch}
                {externalRun.environment.commitSha ? `@${externalRun.environment.commitSha}` : ""}
              </span>
            )}
            {externalRun.environment?.playwrightVersion && (
              <span>Playwright {externalRun.environment.playwrightVersion}</span>
            )}
            {externalRun.environment?.nodeVersion && (
              <span>Node {externalRun.environment.nodeVersion}</span>
            )}
            {externalRun.environment?.os && <span>{externalRun.environment.os}</span>}
            {externalRun.github_repo && <span>Repo: {externalRun.github_repo}</span>}
          </div>
        )}
      </section>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 text-xs">
          {(
            [
              ["all", `All (${counts.all})`],
              ["failed", `Failed (${counts.failed})`],
              ["passed", `Passed (${counts.passed})`],
              ["skipped", `Skipped (${counts.skipped})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 rounded-lg font-medium transition ${
                statusFilter === key
                  ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search test cases..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400"
          />
        </div>
      </div>

      {/* Test Case Results List */}
      <section className="rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#0a0a0a] divide-y divide-zinc-200/70 dark:divide-zinc-800/70 overflow-hidden">
        {filteredTests.length === 0 ? (
          <div className="py-12 text-center text-xs text-zinc-500">
            No test cases match the current filter.
          </div>
        ) : (
          filteredTests.map((t) => {
            const isFail = t.status !== "passed" && t.status !== "skipped";
            const isOpen = expandedRows[t.id] !== undefined ? expandedRows[t.id] : isFail;
            const debugOpen = Boolean(debugOpenRows[t.id]);
            const location = t.line ? `${t.filePath}:${t.line}` : t.filePath;

            return (
              <div key={t.id}>
                {/* Compact Test Row */}
                <button
                  type="button"
                  onClick={() => setExpandedRows((prev) => ({ ...prev, [t.id]: !isOpen }))}
                  className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-50/70 dark:hover:bg-zinc-900/40 transition"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    )}
                    {t.status === "passed" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : t.status === "skipped" ? (
                      <AlertCircle className="w-4 h-4 text-zinc-400 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {t.title}
                      </div>
                      {t.suite && (
                        <div className="text-[11px] text-zinc-500 truncate">{t.suite}</div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isFail && t.classification && (
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${getFailureCategoryStyle(
                          t.classification
                        )}`}
                      >
                        {t.classification}
                      </span>
                    )}
                    {t.githubIssueUrl && (
                      <span className="px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[10px] font-medium">
                        GitHub #{t.githubIssueNumber}
                      </span>
                    )}
                    <span className="text-[11px] font-mono text-zinc-400">
                      {formatDuration(t.durationMs)}
                    </span>
                  </div>
                </button>

                {/* Expanded Test Detail */}
                {isOpen && (
                  <div className="px-4 sm:px-10 pb-4 pt-2 space-y-4 text-xs bg-zinc-50/40 dark:bg-zinc-950/40">
                    {isFail ? (
                      <>
                        {/* AI Failure Investigation Block */}
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                                AI Failure Investigation
                              </span>
                              {t.classification && (
                                <span
                                  className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${getFailureCategoryStyle(
                                    t.classification
                                  )}`}
                                >
                                  {t.classification}
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] font-mono text-zinc-500">{location}</span>
                          </div>

                          {t.explanation && (
                            <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed">
                              {t.explanation}
                            </p>
                          )}

                          {(t.expectedResult || t.actualResult) && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                              {t.expectedResult && (
                                <div className="pl-3 border-l-2 border-emerald-500/60 space-y-0.5">
                                  <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                    Expected
                                  </div>
                                  <div className="font-mono text-[11px] text-zinc-800 dark:text-zinc-200 break-words">
                                    {t.expectedResult}
                                  </div>
                                </div>
                              )}
                              {t.actualResult && (
                                <div className="pl-3 border-l-2 border-rose-500/60 space-y-0.5">
                                  <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                    Actual
                                  </div>
                                  <div className="font-mono text-[11px] text-zinc-800 dark:text-zinc-200 break-words">
                                    {t.actualResult}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {t.suggestedInvestigation && (
                            <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                              <span className="font-medium text-zinc-800 dark:text-zinc-200">
                                Suggested investigation:{" "}
                              </span>
                              {t.suggestedInvestigation}
                            </div>
                          )}
                        </div>

                        {/* Review Failure / GitHub Issue Action Row */}
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200/70 dark:border-zinc-800/70">
                          <div className="flex items-center gap-2 text-[11px]">
                            {t.githubIssueUrl ? (
                              <a
                                href={t.githubIssueUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 font-medium text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                <Bug className="w-3.5 h-3.5" />
                                <span>
                                  GitHub Issue #{t.githubIssueNumber}
                                  {t.githubIssueStatus === "duplicate_linked"
                                    ? " (Linked Duplicate)"
                                    : ""}
                                </span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : t.githubIssueStatus === "rejected" ? (
                              <span className="text-zinc-500">Dismissed — not reported</span>
                            ) : t.githubIssueStatus === "duplicate_linked" ? (
                              <span className="text-blue-600 dark:text-blue-400">
                                Duplicate failure already tracked
                              </span>
                            ) : (
                              <span className="text-zinc-500">
                                {t.githubIssueStatus === "pending_approval"
                                  ? "Awaiting review before creating GitHub issue"
                                  : "No GitHub issue linked"}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            {t.origin === "external" && !t.githubIssueUrl && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewError(null);
                                  setReviewItem(t);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black text-[11px] font-medium hover:bg-zinc-800 dark:hover:bg-zinc-200 transition"
                              >
                                <Bug className="w-3.5 h-3.5" />
                                <span>Review Failure</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Expandable Advanced Debugging Section (Collapsed by default) */}
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              setDebugOpenRows((prev) => ({ ...prev, [t.id]: !debugOpen }))
                            }
                            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
                          >
                            <Code2 className="w-3.5 h-3.5" />
                            <span>
                              {debugOpen ? "Hide" : "Show"} debugging details (error, stack trace
                              {t.screenshots.length > 0
                                ? `, ${t.screenshots.length} screenshot`
                                : ""}
                              {t.traces.length > 0 ? `, ${t.traces.length} trace` : ""})
                            </span>
                          </button>

                          {debugOpen && (
                            <div className="mt-3 space-y-3">
                              {t.errorMessage && (
                                <div className="space-y-1">
                                  <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                    Error Message
                                  </div>
                                  <pre className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-rose-300 text-[11px] font-mono overflow-x-auto whitespace-pre-wrap max-h-48">
                                    {t.errorMessage}
                                  </pre>
                                </div>
                              )}

                              {t.errorStack && (
                                <div className="space-y-1">
                                  <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                    Stack Trace
                                  </div>
                                  <pre className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 text-[11px] font-mono overflow-x-auto whitespace-pre-wrap max-h-56">
                                    {t.errorStack}
                                  </pre>
                                </div>
                              )}

                              {t.screenshots.length > 0 && (
                                <div className="space-y-1.5">
                                  <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 flex items-center gap-1">
                                    <ImageIcon className="w-3 h-3" />
                                    <span>Screenshots</span>
                                  </div>
                                  <div className="flex flex-wrap gap-3">
                                    {t.screenshots.map((s, i) => (
                                      <button
                                        key={i}
                                        type="button"
                                        onClick={() => setLightbox({ url: s.url, title: t.title })}
                                        className="rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden bg-zinc-950 w-64 text-left hover:opacity-90 transition"
                                      >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                          src={s.url}
                                          alt={s.name}
                                          className="w-full h-36 object-cover object-top"
                                        />
                                        <div className="px-2.5 py-1 text-[10px] font-mono text-zinc-400 truncate border-t border-zinc-800">
                                          {s.name}
                                        </div>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {t.traces.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {t.traces.map((tr, i) => (
                                    <a
                                      key={i}
                                      href={tr.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                    >
                                      <Paperclip className="w-3 h-3" />
                                      <span>{tr.name}</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-zinc-500">
                        <span>Status: {t.status}</span>
                        <span>Browser: {t.browser}</span>
                        <span className="font-mono">{location}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {/* Review Failure Modal (Human-in-the-loop before GitHub Issue Creation) */}
      {reviewItem && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !reviewBusy && setReviewItem(null)}
        >
          <div
            className="max-w-2xl w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Review Failure Before Reporting
                </h2>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Confirm this is a genuine application bug before creating a GitHub issue.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewItem(null)}
                className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {reviewItem.githubIssueTitle || `[Playwright Bug] ${reviewItem.title}`}
                </div>
                {reviewItem.classification && (
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${getFailureCategoryStyle(
                      reviewItem.classification
                    )}`}
                  >
                    {reviewItem.classification}
                  </span>
                )}
              </div>

              {reviewItem.classification && reviewItem.classification !== "Application Bug" && (
                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-[11px]">
                  AI classified this failure as <strong>{reviewItem.classification}</strong>. You
                  can dismiss it instead of creating a bug report, or proceed if you verified it is
                  an application defect.
                </div>
              )}

              {reviewItem.screenshots[0] && (
                <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden bg-zinc-950">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={reviewItem.screenshots[0].url}
                    alt={reviewItem.title}
                    className="w-full max-h-56 object-contain"
                  />
                </div>
              )}

              {reviewItem.githubIssueBody && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-zinc-500">
                      Issue Body Preview
                    </span>
                    <span className="text-[11px] font-mono text-zinc-500">
                      {integration?.effective_github_repo || "No repo configured"}
                    </span>
                  </div>
                  <pre className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 overflow-x-auto whitespace-pre-wrap max-h-52">
                    {reviewItem.githubIssueBody}
                  </pre>
                </div>
              )}

              {integration && !integration.github_token_configured && (
                <form
                  onSubmit={handleSaveInlineToken}
                  className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/5 space-y-2.5"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Connect GitHub Token to publish issues</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      value={quickGithubToken}
                      onChange={(e) => setQuickGithubToken(e.target.value)}
                      placeholder="ghp_... or github_pat_..."
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-white dark:bg-zinc-950 text-xs font-mono"
                    />
                    <button
                      type="submit"
                      disabled={savingToken || !quickGithubToken.trim()}
                      className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black text-[11px] font-medium disabled:opacity-50"
                    >
                      {savingToken ? "Saving..." : "Save Token"}
                    </button>
                  </div>
                </form>
              )}

              {reviewError && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{reviewError}</span>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 bg-zinc-50/50 dark:bg-zinc-950/50">
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => handleDismissIssue(reviewItem)}
                className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-50"
              >
                Dismiss
              </button>

              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => handleCreateGitHubIssue(reviewItem)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black text-xs font-medium hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50"
              >
                {reviewBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Create GitHub Issue</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Screenshot Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="max-w-5xl w-full rounded-xl border border-zinc-800 bg-zinc-950 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-zinc-200 truncate">{lightbox.title}</span>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 max-h-[80vh] overflow-auto flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightbox.url}
                alt={lightbox.title}
                className="max-w-full h-auto rounded border border-zinc-800"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
