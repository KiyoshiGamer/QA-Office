"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  ExternalLink,
  Eye,
  GitBranch,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Paperclip,
  Radio,
  RefreshCw,
  Send,
  Settings,
  Terminal,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import {
  qaApi,
  type ExternalRunsSummary,
  type ExternalTestResultRecord,
  type ExternalTestRunRecord,
  type FailureClassification,
  type PlaywrightIntegrationConfig,
} from "../../../../lib/api";
import { useProjectWorkspace } from "../../../../components/ProjectWorkspaceContext";

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function friendlySource(source: string): string {
  switch (source) {
    case "vscode":
      return "VS Code";
    case "ci":
      return "CI Pipeline";
    case "cli":
      return "Terminal";
    default:
      return "External";
  }
}

function extractSuiteName(fullTitle: string, title: string): string | null {
  if (!fullTitle || fullTitle === title) return null;
  const parts = fullTitle
    .split(" > ")
    .map((p) => p.trim())
    .filter((p) => p && p !== title && !/\.(spec|test)\.(ts|js|tsx|jsx)$/i.test(p));
  return parts.length > 0 ? parts.join(" › ") : null;
}

function getQaVerdict(c: FailureClassification | null): {
  badge: string;
  guidance: string;
  badgeClass: string;
  boxClass: string;
  icon: "bug" | "script" | "env";
} {
  switch (c) {
    case "application_bug":
      return {
        badge: "Likely App Bug",
        guidance:
          "The app did not behave as expected. Review the screenshot and details below, then report it to developers on GitHub.",
        badgeClass: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
        boxClass: "bg-rose-500/5 border-rose-500/20 text-rose-700 dark:text-rose-300",
        icon: "bug",
      };
    case "test_script_error":
      return {
        badge: "Test Script Issue",
        guidance:
          "The automated test code itself broke (not the app). No GitHub bug is needed — ask an automation engineer to fix this test.",
        badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
        boxClass: "bg-amber-500/5 border-amber-500/20 text-amber-800 dark:text-amber-200",
        icon: "script",
      };
    case "environment_issue":
      return {
        badge: "Environment Problem",
        guidance:
          "The test couldn't reach the app or server timed out. Check that the website/server is running and try again.",
        badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
        boxClass: "bg-blue-500/5 border-blue-500/20 text-blue-800 dark:text-blue-200",
        icon: "env",
      };
    case "infrastructure_failure":
      return {
        badge: "Browser / Setup Issue",
        guidance:
          "The test browser crashed or failed to start. Re-run the test to see if it reproduces.",
        badgeClass: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
        boxClass: "bg-purple-500/5 border-purple-500/20 text-purple-800 dark:text-purple-200",
        icon: "env",
      };
    default:
      return {
        badge: "Needs Check",
        guidance: "Review the error message and screenshot below to decide if this is a bug.",
        badgeClass: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-400 border-zinc-500/30",
        boxClass: "bg-zinc-500/5 border-zinc-500/20 text-zinc-700 dark:text-zinc-300",
        icon: "env",
      };
  }
}

function ExternalTestRunsContent() {
  const { projectId, bundle } = useProjectWorkspace();
  const searchParams = useSearchParams();
  const queryRunId = searchParams.get("runId");

  const [summary, setSummary] = useState<ExternalRunsSummary | null>(null);
  const [runs, setRuns] = useState<ExternalTestRunRecord[]>([]);
  const [integration, setIntegration] = useState<PlaywrightIntegrationConfig | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(queryRunId);
  const [activeRun, setActiveRun] = useState<ExternalTestRunRecord | null>(null);
  const [results, setResults] = useState<ExternalTestResultRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [filter, setFilter] = useState<"pending" | "failed" | "all" | "passed" | "skipped">("failed");
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [showTechByCard, setShowTechByCard] = useState<Record<string, boolean>>({});
  const [previewIssueByCard, setPreviewIssueByCard] = useState<Record<string, boolean>>({});
  const [showRunEnv, setShowRunEnv] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; title: string } | null>(null);

  // Per-card GitHub action state so errors appear right next to the clicked button!
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});
  const [cardSuccess, setCardSuccess] = useState<Record<string, string>>({});

  // Quick inline GitHub token setup (no .env editing required for manual QA testers)
  const [showTokenSetup, setShowTokenSetup] = useState(false);
  const [quickGithubToken, setQuickGithubToken] = useState("");
  const [savingToken, setSavingToken] = useState(false);
  const [tokenNotice, setTokenNotice] = useState<string | null>(null);

  const refreshAll = useCallback(
    async (runIdToReload?: string | null) => {
      try {
        const [runsData, intData] = await Promise.all([
          qaApi.listExternalRuns(projectId),
          qaApi.getPlaywrightIntegration(projectId),
        ]);
        setSummary(runsData.summary);
        setRuns(runsData.runs);
        setIntegration(intData.integration);
        const targetId =
          runIdToReload ||
          (queryRunId && runsData.runs.some((r) => r.id === queryRunId) ? queryRunId : null) ||
          (selectedRunId && runsData.runs.some((r) => r.id === selectedRunId)
            ? selectedRunId
            : runsData.runs[0]?.id || null);
        setSelectedRunId(targetId);
        if (targetId) {
          const detail = await qaApi.getExternalRunDetail(projectId, targetId);
          setActiveRun(detail.run);
          setResults(detail.results);
        }
      } catch {
        // backend offline
      }
    },
    [projectId, queryRunId, selectedRunId]
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      qaApi.listExternalRuns(projectId),
      qaApi.getPlaywrightIntegration(projectId),
    ])
      .then(([data, intData]) => {
        if (!active) return;
        setSummary(data.summary);
        setRuns(data.runs);
        setIntegration(intData.integration);
        setSelectedRunId((prev) => {
          if (queryRunId && data.runs.some((r) => r.id === queryRunId)) return queryRunId;
          if (prev && data.runs.some((r) => r.id === prev)) return prev;
          return data.runs[0]?.id || null;
        });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, queryRunId]);

  useEffect(() => {
    if (!selectedRunId) return;
    let active = true;
    qaApi
      .getExternalRunDetail(projectId, selectedRunId)
      .then((detail) => {
        if (!active) return;
        setActiveRun(detail.run);
        setResults(detail.results);
        // Smart default filter: show Failures if any exist, otherwise All
        const hasFailures = detail.results.some(
          (r) => r.status === "failed" || r.status === "timedOut" || r.status === "interrupted"
        );
        setFilter((prev) => (prev === "failed" && !hasFailures ? "all" : prev));
      })
      .catch(() => {
        if (!active) return;
        setActiveRun(null);
        setResults([]);
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, selectedRunId]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        qaApi
          .listExternalRuns(projectId)
          .then((data) => {
            setSummary(data.summary);
            setRuns(data.runs);
          })
          .catch(() => {});
      }
    }, 6000);
    return () => clearInterval(interval);
  }, [projectId]);

  const counts = useMemo(() => {
    let failed = 0;
    let passed = 0;
    let skipped = 0;
    let pending = 0;
    for (const r of results) {
      if (r.status === "passed") passed++;
      else if (r.status === "skipped") skipped++;
      else failed++;
      if (r.github_issue_status === "pending_approval") pending++;
    }
    return { all: results.length, failed, passed, skipped, pending };
  }, [results]);

  const filteredResults = useMemo(() => {
    return results.filter((r) => {
      if (filter === "failed") {
        return r.status === "failed" || r.status === "timedOut" || r.status === "interrupted";
      }
      if (filter === "passed") return r.status === "passed";
      if (filter === "skipped") return r.status === "skipped";
      if (filter === "pending") return r.github_issue_status === "pending_approval";
      return true;
    });
  }, [results, filter]);

  const handleSaveQuickToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickGithubToken.trim()) return;
    setSavingToken(true);
    setTokenNotice(null);
    try {
      const { integration: updated } = await qaApi.updatePlaywrightIntegration(projectId, {
        github_token: quickGithubToken.trim(),
      });
      setIntegration(updated);
      setQuickGithubToken("");
      setShowTokenSetup(false);
      setCardErrors({});
      setTokenNotice("GitHub connected! You can now publish bug reports directly to GitHub.");
      setTimeout(() => setTokenNotice(null), 4000);
    } catch (err) {
      setTokenNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingToken(false);
    }
  };

  const handleApproveIssue = async (result: ExternalTestResultRecord) => {
    if (!activeRun) return;
    setActionBusyId(result.id);
    setCardErrors((prev) => {
      const next = { ...prev };
      delete next[result.id];
      return next;
    });
    try {
      const res = await qaApi.approveExternalIssue(projectId, activeRun.id, result.id);
      setCardSuccess((prev) => ({
        ...prev,
        [result.id]: res.duplicate
          ? `Linked to existing GitHub Issue #${res.result.github_issue_number}`
          : `Created GitHub Issue #${res.result.github_issue_number}`,
      }));
      await refreshAll(activeRun.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setCardErrors((prev) => ({ ...prev, [result.id]: msg }));
      if (/GITHUB_TOKEN/i.test(msg)) {
        setShowTokenSetup(true);
      }
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRejectIssue = async (result: ExternalTestResultRecord) => {
    if (!activeRun) return;
    setActionBusyId(result.id);
    setCardErrors((prev) => {
      const next = { ...prev };
      delete next[result.id];
      return next;
    });
    try {
      await qaApi.rejectExternalIssue(projectId, activeRun.id, result.id);
      await refreshAll(activeRun.id);
    } catch (err) {
      setCardErrors((prev) => ({
        ...prev,
        [result.id]: err instanceof Error ? err.message : String(err),
      }));
    } finally {
      setActionBusyId(null);
    }
  };

  if (!bundle) return null;

  const activePassRate =
    activeRun && activeRun.total_tests > 0
      ? Math.round((activeRun.passed_count / activeRun.total_tests) * 1000) / 10
      : 0;
  const activeFailCount = activeRun ? activeRun.failed_count + activeRun.timed_out_count : 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Radio className="w-4 h-4 text-emerald-500" />
            <span>External Test Runs</span>
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Review automated test results, inspect failure screenshots, and send confirmed bugs to GitHub in one click.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => refreshAll(selectedRunId)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>

          <Link
            href={`/projects/${projectId}/settings`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 transition"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </Link>
        </div>
      </div>

      {/* Friendly GitHub Connection Notice (when GitHub token is not yet configured) */}
      {integration && !integration.github_token_configured && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs">
              <KeyRound className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-amber-900 dark:text-amber-200">
                  Connect GitHub to publish bug reports
                </div>
                <p className="text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                  Test results are already being received! Add a GitHub Personal Access Token (with{" "}
                  <code className="font-mono">Issues: Read and write</code>) so clicking{" "}
                  <strong>Approve &amp; Create Issue</strong> posts bugs directly to{" "}
                  <code className="font-mono">
                    {integration.effective_github_repo || "your repository"}
                  </code>
                  .
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowTokenSetup((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium shrink-0 transition"
            >
              {showTokenSetup ? "Hide" : "Connect GitHub Token"}
            </button>
          </div>

          {showTokenSetup && (
            <form
              onSubmit={handleSaveQuickToken}
              className="pt-2 border-t border-amber-500/20 flex flex-wrap items-center gap-2"
            >
              <input
                type="password"
                value={quickGithubToken}
                onChange={(e) => setQuickGithubToken(e.target.value)}
                placeholder="Paste GitHub token (ghp_... or github_pat_...)"
                required
                className="flex-1 min-w-[260px] px-3 py-1.5 text-xs font-mono rounded-lg border border-amber-500/40 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
              />
              <button
                type="submit"
                disabled={savingToken || !quickGithubToken.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black text-xs font-medium disabled:opacity-50"
              >
                {savingToken && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Token</span>
              </button>
            </form>
          )}
        </div>
      )}

      {tokenNotice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{tokenNotice}</span>
        </div>
      )}

      {/* Clean 4-Card Summary Strip */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-4">
            <div className="text-[11px] font-medium text-zinc-500">Total Test Runs</div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                {summary.totalRuns}
              </span>
              <span className="text-[11px] text-zinc-500">
                avg {formatDuration(summary.avgDurationMs)}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-4">
            <div className="text-[11px] font-medium text-zinc-500">Overall Pass Rate</div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                {summary.passRate}%
              </span>
              <span className="text-[11px] text-zinc-500">{summary.totalTests} tests</span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all"
                style={{ width: `${Math.min(100, summary.passRate)}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-4">
            <div className="text-[11px] font-medium text-zinc-500">Passed / Failed / Skipped</div>
            <div className="mt-1 flex items-baseline gap-2 font-mono text-lg font-semibold">
              <span className="text-emerald-600 dark:text-emerald-400">{summary.passed}</span>
              <span className="text-zinc-400 text-xs">/</span>
              <span className="text-rose-600 dark:text-rose-400">
                {summary.failed + summary.timedOut}
              </span>
              <span className="text-zinc-400 text-xs">/</span>
              <span className="text-zinc-500">{summary.skipped}</span>
            </div>
          </div>

          <div
            className={`rounded-xl border p-4 ${
              summary.issuesPendingApproval > 0
                ? "border-amber-500/40 bg-amber-500/5"
                : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a]"
            }`}
          >
            <div className="text-[11px] font-medium text-zinc-500">GitHub Bugs</div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                {summary.issuesPendingApproval > 0
                  ? `${summary.issuesPendingApproval} to review`
                  : `${summary.issuesCreated} reported`}
              </span>
              {summary.issuesPendingApproval > 0 && summary.issuesCreated > 0 && (
                <span className="text-[11px] text-zinc-500">{summary.issuesCreated} sent</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-xs text-zinc-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading external test runs...</span>
        </div>
      ) : runs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-12 text-center space-y-3">
          <Terminal className="w-8 h-8 text-zinc-400 mx-auto" />
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            No test runs received yet
          </h2>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            Run your Playwright tests from VS Code Test Explorer or the terminal and results will show up here automatically.
          </p>
          <Link
            href={`/projects/${projectId}/settings`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Open Integration Setup</span>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Recent Runs */}
          <aside className="lg:col-span-3 rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800">
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Recent Runs ({runs.length})
              </span>
            </div>
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800/80 max-h-[680px] overflow-y-auto">
              {runs.map((run, idx) => {
                const isSelected = selectedRunId === run.id;
                const failTotal = run.failed_count + run.timed_out_count;
                const allPassed = failTotal === 0 && run.total_tests > 0;
                const pct =
                  run.total_tests > 0 ? Math.round((run.passed_count / run.total_tests) * 100) : 0;

                return (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => setSelectedRunId(run.id)}
                    className={`w-full text-left px-3.5 py-3 space-y-2 transition text-xs ${
                      isSelected
                        ? "bg-zinc-100 dark:bg-zinc-900 border-l-2 border-zinc-900 dark:border-zinc-100"
                        : "hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {allPassed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                        )}
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          Run #{runs.length - idx}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                          {friendlySource(run.source)}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-zinc-500">
                        {formatDuration(run.duration_ms)}
                      </span>
                    </div>

                    {/* Visual Pass/Fail Mini Bar */}
                    <div className="h-1.5 w-full rounded-full bg-rose-500/30 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-500 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{new Date(run.created_at).toLocaleTimeString()}</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-emerald-600 dark:text-emerald-400">
                          {run.passed_count} passed
                        </span>
                        {failTotal > 0 && (
                          <span className="font-mono text-rose-600 dark:text-rose-400">
                            · {failTotal} failed
                          </span>
                        )}
                      </div>
                    </div>

                    {(run.issues_pending_count ?? 0) > 0 && (
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300">
                        <Bug className="w-3 h-3" />
                        <span>{run.issues_pending_count} bug(s) ready to review</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right: Active Run Workspace */}
          <div className="lg:col-span-9 space-y-4">
            {loadingDetail && !activeRun ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading test results...</span>
              </div>
            ) : (
              activeRun && (
                <>
                  {/* Friendly Run Health Header */}
                  <section className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        {activeFailCount === 0 ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>All Tests Passed</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{activeFailCount} Test{activeFailCount === 1 ? "" : "s"} Failed</span>
                          </span>
                        )}
                        <span className="text-xs text-zinc-600 dark:text-zinc-300">
                          <strong>{activeRun.passed_count}</strong> of{" "}
                          <strong>{activeRun.total_tests}</strong> passed ({activePassRate}%) ·{" "}
                          {formatDuration(activeRun.duration_ms)}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-zinc-500">
                        <span>{new Date(activeRun.created_at).toLocaleString()}</span>
                        <button
                          type="button"
                          onClick={() => setShowRunEnv((v) => !v)}
                          className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 underline underline-offset-2"
                        >
                          <span>{showRunEnv ? "Hide" : "Show"} technical details</span>
                        </button>
                      </div>
                    </div>

                    {/* Visual Progress Bar */}
                    <div className="h-2 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden flex">
                      {activeRun.total_tests > 0 && (
                        <>
                          <div
                            className="h-full bg-emerald-500"
                            style={{
                              width: `${(activeRun.passed_count / activeRun.total_tests) * 100}%`,
                            }}
                          />
                          <div
                            className="h-full bg-rose-500"
                            style={{
                              width: `${(activeFailCount / activeRun.total_tests) * 100}%`,
                            }}
                          />
                        </>
                      )}
                    </div>

                    {/* Collapsible Technical Environment Info (hidden by default for manual QA clarity) */}
                    {showRunEnv && (
                      <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] font-mono text-zinc-500">
                        <span>Source: {friendlySource(activeRun.source)}</span>
                        {activeRun.environment?.branch && (
                          <span className="inline-flex items-center gap-1">
                            <GitBranch className="w-3 h-3" />
                            {activeRun.environment.branch}
                            {activeRun.environment.commitSha
                              ? `@${activeRun.environment.commitSha}`
                              : ""}
                          </span>
                        )}
                        {activeRun.environment?.playwrightVersion && (
                          <span>Playwright {activeRun.environment.playwrightVersion}</span>
                        )}
                        {activeRun.environment?.nodeVersion && (
                          <span>Node {activeRun.environment.nodeVersion}</span>
                        )}
                        {activeRun.environment?.os && <span>{activeRun.environment.os}</span>}
                        {activeRun.github_repo && <span>GitHub: {activeRun.github_repo}</span>}
                      </div>
                    )}
                  </section>

                  {/* Filter Tabs */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {counts.pending > 0 && (
                        <button
                          type="button"
                          onClick={() => setFilter("pending")}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition ${
                            filter === "pending"
                              ? "bg-amber-600 text-white"
                              : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/20"
                          }`}
                        >
                          <Bug className="w-3.5 h-3.5" />
                          <span>Needs Review ({counts.pending})</span>
                        </button>
                      )}
                      {(
                        [
                          ["failed", `Failures (${counts.failed})`],
                          ["all", `All Tests (${counts.all})`],
                          ["passed", `Passed (${counts.passed})`],
                          ["skipped", `Skipped (${counts.skipped})`],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setFilter(key)}
                          className={`px-3 py-1.5 rounded-lg font-medium transition ${
                            filter === key
                              ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black"
                              : "bg-white dark:bg-[#0a0a0a] border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Test Result Cards */}
                  {filteredResults.length === 0 ? (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-10 text-center text-xs text-zinc-500">
                      No tests in this view.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredResults.map((res) => {
                        const isFailure =
                          res.status === "failed" ||
                          res.status === "timedOut" ||
                          res.status === "interrupted";
                        const isExpanded =
                          expandedCards[res.id] !== undefined ? expandedCards[res.id] : isFailure;
                        const verdict = getQaVerdict(res.failure_classification);
                        const suiteName = extractSuiteName(res.full_title, res.title);
                        const screenshots = (res.attachments || []).filter(
                          (a) => a.kind === "screenshot"
                        );
                        const otherAttachments = (res.attachments || []).filter(
                          (a) => a.kind !== "screenshot"
                        );
                        const cardErr = cardErrors[res.id];
                        const cardOk = cardSuccess[res.id];

                        return (
                          <article
                            key={res.id}
                            className={`rounded-xl border bg-white dark:bg-[#0a0a0a] overflow-hidden transition ${
                              isFailure
                                ? "border-zinc-200 dark:border-zinc-800"
                                : "border-zinc-200/70 dark:border-zinc-800/70"
                            }`}
                          >
                            {/* Card Header (Always Visible & Clean) */}
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCards((prev) => ({ ...prev, [res.id]: !isExpanded }))
                              }
                              className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-50/80 dark:hover:bg-zinc-900/40 transition"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                                )}
                                {res.status === "passed" ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                ) : res.status === "skipped" ? (
                                  <AlertCircle className="w-4 h-4 text-zinc-400 shrink-0" />
                                ) : (
                                  <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                    {res.title}
                                  </div>
                                  {suiteName && (
                                    <div className="text-[11px] text-zinc-500 truncate">
                                      {suiteName}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {isFailure && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${verdict.badgeClass}`}
                                  >
                                    {verdict.badge}
                                  </span>
                                )}
                                {res.github_issue_url && (
                                  <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[10px] font-medium">
                                    GitHub #{res.github_issue_number}
                                  </span>
                                )}
                                <span className="text-[11px] font-mono text-zinc-400">
                                  {formatDuration(res.duration_ms)}
                                </span>
                              </div>
                            </button>

                            {/* Expanded Body for Failures (or Clicked Passed Tests) */}
                            {isExpanded && (
                              <div className="px-4 pb-4 pt-2 border-t border-zinc-200/70 dark:border-zinc-800/70 space-y-3.5 text-xs">
                                {isFailure ? (
                                  <>
                                    {/* Plain-English Guidance Box for Manual QA */}
                                    <div
                                      className={`p-3 rounded-lg border flex items-start gap-2.5 ${verdict.boxClass}`}
                                    >
                                      {verdict.icon === "bug" ? (
                                        <Bug className="w-4 h-4 shrink-0 mt-0.5" />
                                      ) : verdict.icon === "script" ? (
                                        <Wrench className="w-4 h-4 shrink-0 mt-0.5" />
                                      ) : (
                                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                      )}
                                      <div className="space-y-0.5">
                                        <div className="font-semibold">{verdict.badge}</div>
                                        <p className="text-[11px] opacity-90">{verdict.guidance}</p>
                                      </div>
                                    </div>

                                    {/* Expected vs Actual (Plain Side-by-Side) */}
                                    {(res.expected_result || res.actual_result) && (
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        {res.expected_result && (
                                          <div className="p-3 rounded-lg bg-emerald-500/5 border border-emerald-500/20">
                                            <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 mb-1">
                                              Expected Result
                                            </div>
                                            <div className="font-mono text-[11px] text-zinc-800 dark:text-zinc-200 break-words">
                                              {res.expected_result}
                                            </div>
                                          </div>
                                        )}
                                        {res.actual_result && (
                                          <div className="p-3 rounded-lg bg-rose-500/5 border border-rose-500/20">
                                            <div className="text-[10px] font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-300 mb-1">
                                              Actual Result
                                            </div>
                                            <div className="font-mono text-[11px] text-zinc-800 dark:text-zinc-200 break-words">
                                              {res.actual_result}
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {/* Failure Screenshot Preview (Click to Enlarge) */}
                                    {screenshots.length > 0 && (
                                      <div className="space-y-1.5">
                                        <div className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
                                          <ImageIcon className="w-3.5 h-3.5" />
                                          <span>Screenshot at Failure (click to enlarge)</span>
                                        </div>
                                        <div className="flex flex-wrap gap-3">
                                          {screenshots.map((att, idx) =>
                                            att.storedFileName ? (
                                              <button
                                                key={idx}
                                                type="button"
                                                onClick={() =>
                                                  setLightboxUrl({
                                                    url: qaApi.externalArtifactUrl(
                                                      projectId,
                                                      activeRun.id,
                                                      att.storedFileName!
                                                    ),
                                                    title: res.title,
                                                  })
                                                }
                                                className="group relative rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden bg-zinc-950 w-72 text-left"
                                              >
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img
                                                  src={qaApi.externalArtifactUrl(
                                                    projectId,
                                                    activeRun.id,
                                                    att.storedFileName
                                                  )}
                                                  alt={att.name}
                                                  className="w-full h-40 object-cover object-top group-hover:opacity-90 transition"
                                                />
                                                <div className="px-2.5 py-1.5 text-[11px] text-zinc-300 bg-zinc-900/90 flex items-center justify-between">
                                                  <span className="truncate">{att.name}</span>
                                                  <span className="text-[10px] text-zinc-400">
                                                    Zoom
                                                  </span>
                                                </div>
                                              </button>
                                            ) : null
                                          )}
                                        </div>
                                      </div>
                                    )}

                                    {/* Short Error Summary */}
                                    {res.error_message && (
                                      <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-1">
                                        <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                          Error Summary
                                        </div>
                                        <p className="font-mono text-[11px] text-rose-700 dark:text-rose-300 whitespace-pre-wrap break-words">
                                          {res.error_message.split(/\r?\n/).slice(0, 4).join("\n")}
                                        </p>
                                      </div>
                                    )}

                                    {/* Collapsible Technical Details (Stack Trace, File Path, Trace Zip) */}
                                    <div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setShowTechByCard((prev) => ({
                                            ...prev,
                                            [res.id]: !prev[res.id],
                                          }))
                                        }
                                        className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                                      >
                                        <Code2 className="w-3.5 h-3.5" />
                                        <span>
                                          {showTechByCard[res.id] ? "Hide" : "Show"} technical details
                                          (code location, stack trace
                                          {otherAttachments.length > 0
                                            ? `, ${otherAttachments.length} attachment`
                                            : ""}
                                          )
                                        </span>
                                      </button>

                                      {showTechByCard[res.id] && (
                                        <div className="mt-2 p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2.5 text-[11px] font-mono text-zinc-300">
                                          <div className="text-zinc-400">
                                            File: {res.file_path}
                                            {res.line ? `:${res.line}` : ""} · Browser:{" "}
                                            {res.browser || "chromium"}
                                          </div>
                                          {res.error_stack && (
                                            <pre className="overflow-x-auto whitespace-pre-wrap max-h-48 text-zinc-300">
                                              {res.error_stack}
                                            </pre>
                                          )}
                                          {otherAttachments.length > 0 && (
                                            <div className="flex flex-wrap gap-2 pt-1">
                                              {otherAttachments.map((att, idx) =>
                                                att.storedFileName ? (
                                                  <a
                                                    key={idx}
                                                    href={qaApi.externalArtifactUrl(
                                                      projectId,
                                                      activeRun.id,
                                                      att.storedFileName
                                                    )}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-900 border border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                                                  >
                                                    <Paperclip className="w-3 h-3" />
                                                    <span>Download {att.name}</span>
                                                    <ExternalLink className="w-3 h-3" />
                                                  </a>
                                                ) : null
                                              )}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>

                                    {/* Optional Bug Report Preview before Sending to GitHub */}
                                    {previewIssueByCard[res.id] && res.github_issue_body && (
                                      <div className="p-3.5 rounded-lg border border-blue-500/30 bg-blue-500/5 space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                                            GitHub Bug Report Preview
                                          </span>
                                          <div className="flex items-center gap-1">
                                            {(res.github_issue_labels || []).map((lbl) => (
                                              <span
                                                key={lbl}
                                                className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[10px] font-mono"
                                              >
                                                {lbl}
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                          {res.github_issue_title}
                                        </div>
                                        <pre className="p-2.5 rounded bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 overflow-x-auto whitespace-pre-wrap max-h-56">
                                          {res.github_issue_body}
                                        </pre>
                                      </div>
                                    )}

                                    {/* Inline Error or Success Right Inside the Card */}
                                    {cardErr && (
                                      <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                          <AlertTriangle className="w-4 h-4 shrink-0" />
                                          <span>{cardErr}</span>
                                        </div>
                                        {/GITHUB_TOKEN/i.test(cardErr) && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setShowTokenSetup(true);
                                              window.scrollTo({ top: 0, behavior: "smooth" });
                                            }}
                                            className="px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-medium"
                                          >
                                            Connect GitHub Token
                                          </button>
                                        )}
                                      </div>
                                    )}

                                    {cardOk && (
                                      <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
                                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                                        <span>{cardOk}</span>
                                      </div>
                                    )}

                                    {/* Action Bar */}
                                    <div className="pt-2.5 border-t border-zinc-200/70 dark:border-zinc-800/70 flex flex-wrap items-center justify-between gap-2">
                                      <div className="text-[11px] text-zinc-500 flex items-center gap-2">
                                        {res.github_issue_url ? (
                                          <a
                                            href={res.github_issue_url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black font-medium"
                                          >
                                            <Bug className="w-3.5 h-3.5" />
                                            <span>
                                              Open GitHub Issue #{res.github_issue_number}
                                              {res.github_issue_status === "duplicate_linked"
                                                ? " (Already Reported)"
                                                : ""}
                                            </span>
                                            <ExternalLink className="w-3 h-3" />
                                          </a>
                                        ) : res.github_issue_status === "pending_approval" ? (
                                          <span className="text-amber-600 dark:text-amber-400 font-medium">
                                            Ready for your review before posting to GitHub
                                          </span>
                                        ) : res.github_issue_status === "duplicate_linked" ? (
                                          <span className="text-blue-600 dark:text-blue-400 font-medium">
                                            Same bug already queued/reported
                                          </span>
                                        ) : res.github_issue_status === "rejected" ? (
                                          <span>Dismissed (not sent to GitHub)</span>
                                        ) : res.github_issue_status === "skipped" ? (
                                          <span>
                                            Not sent to GitHub (classified as {verdict.badge})
                                          </span>
                                        ) : res.github_issue_status === "failed" ? (
                                          <span className="text-rose-600 dark:text-rose-400">
                                            Last attempt failed: {res.github_issue_error}
                                          </span>
                                        ) : (
                                          <span>Not yet reported to GitHub</span>
                                        )}
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2">
                                        {res.github_issue_body && !res.github_issue_url && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setPreviewIssueByCard((prev) => ({
                                                ...prev,
                                                [res.id]: !prev[res.id],
                                              }))
                                            }
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                                          >
                                            <Eye className="w-3.5 h-3.5" />
                                            <span>
                                              {previewIssueByCard[res.id]
                                                ? "Hide Preview"
                                                : "Preview Bug Report"}
                                            </span>
                                          </button>
                                        )}

                                        {res.github_issue_status === "pending_approval" && (
                                          <>
                                            <button
                                              type="button"
                                              disabled={actionBusyId === res.id}
                                              onClick={() => handleRejectIssue(res)}
                                              className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-50"
                                            >
                                              Not a Bug
                                            </button>
                                            <button
                                              type="button"
                                              disabled={actionBusyId === res.id}
                                              onClick={() => handleApproveIssue(res)}
                                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium disabled:opacity-50"
                                            >
                                              {actionBusyId === res.id ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                              ) : (
                                                <Send className="w-3.5 h-3.5" />
                                              )}
                                              <span>Approve &amp; Create Issue</span>
                                            </button>
                                          </>
                                        )}

                                        {!res.github_issue_url &&
                                          (res.github_issue_status === "none" ||
                                            res.github_issue_status === "failed" ||
                                            res.github_issue_status === "rejected") && (
                                            <button
                                              type="button"
                                              disabled={actionBusyId === res.id}
                                              onClick={() => handleApproveIssue(res)}
                                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black text-[11px] font-medium disabled:opacity-50"
                                            >
                                              {actionBusyId === res.id ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                              ) : (
                                                <Send className="w-3.5 h-3.5" />
                                              )}
                                              <span>
                                                {res.github_issue_status === "failed"
                                                  ? "Retry Creating Issue"
                                                  : "Create GitHub Issue"}
                                              </span>
                                            </button>
                                          )}
                                      </div>
                                    </div>
                                  </>
                                ) : (
                                  <div className="text-[11px] text-zinc-500 flex flex-wrap gap-x-4 gap-y-1">
                                    <span>Status: {res.status}</span>
                                    <span>Browser: {res.browser || "chromium"}</span>
                                    <span className="font-mono">{res.file_path}</span>
                                  </div>
                                )}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </>
              )
            )}
          </div>
        </div>
      )}

      {/* Screenshot Lightbox Modal */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="max-w-5xl w-full rounded-xl border border-zinc-800 bg-zinc-950 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-zinc-200 truncate">
                {lightboxUrl.title}
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={lightboxUrl.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 text-zinc-200 text-[11px] hover:bg-zinc-700"
                >
                  <span>Open Original</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxUrl(null)}
                  className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-3 bg-zinc-900/50 max-h-[80vh] overflow-auto flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxUrl.url}
                alt={lightboxUrl.title}
                className="max-w-full h-auto rounded border border-zinc-800"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ExternalTestRunsPage() {
  return (
    <Suspense
      fallback={
        <div className="py-16 flex items-center justify-center gap-2 text-xs text-zinc-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading external test runs...</span>
        </div>
      }
    >
      <ExternalTestRunsContent />
    </Suspense>
  );
}
