"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  ExternalLink,
  GitBranch,
  Loader2,
  Play,
  RefreshCw,
  Settings2,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import {
  qaApi,
  type ExternalTestRunRecord,
  type GitSyncResult,
} from "../../../../lib/api";
import {
  formatDuration,
  getSourceMeta,
  mergeUnifiedRuns,
  type UnifiedRunSource,
} from "../../../../lib/unifiedRuns";
import { useProjectWorkspace } from "../../../../components/ProjectWorkspaceContext";

const SOURCE_FILTERS: Array<{ id: "all" | UnifiedRunSource; label: string }> = [
  { id: "all", label: "All Sources" },
  { id: "local", label: "Local" },
  { id: "cli", label: "Playwright CLI" },
  { id: "vscode", label: "VS Code Extension" },
  { id: "mcp", label: "MCP" },
  { id: "ci", label: "CI" },
];

export default function UnifiedTestRunsPage() {
  const router = useRouter();
  const { projectId, bundle, busyAction, refreshBundle, runAction } = useProjectWorkspace();

  const [externalRuns, setExternalRuns] = useState<ExternalTestRunRecord[]>([]);
  const [loadingExternal, setLoadingExternal] = useState(true);
  const [sourceFilter, setSourceFilter] = useState<"all" | UnifiedRunSource>("all");
  const [showConfig, setShowConfig] = useState(false);
  const [showReportDrawer, setShowReportDrawer] = useState(false);
  const [lastGitSync, setLastGitSync] = useState<GitSyncResult | null>(null);
  const [outputTargetOverride, setOutputTargetOverride] = useState<
    "github" | "local_path" | null
  >(null);

  const loadExternalRuns = useCallback(async () => {
    try {
      const data = await qaApi.listExternalRuns(projectId);
      setExternalRuns(data.runs);
    } catch {
      // backend offline
    } finally {
      setLoadingExternal(false);
    }
  }, [projectId]);

  useEffect(() => {
    let active = true;
    qaApi
      .listExternalRuns(projectId)
      .then((data) => {
        if (active) setExternalRuns(data.runs);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingExternal(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        qaApi
          .listExternalRuns(projectId)
          .then((data) => setExternalRuns(data.runs))
          .catch(() => {});
      }
    }, 6000);
    return () => clearInterval(interval);
  }, [projectId]);

  const localRuns = useMemo(() => {
    if (!bundle) return [];
    return bundle.testRuns?.length ? bundle.testRuns : bundle.latestRun ? [bundle.latestRun] : [];
  }, [bundle]);

  const allRuns = useMemo(
    () => mergeUnifiedRuns(localRuns, externalRuns),
    [localRuns, externalRuns]
  );

  const filteredRuns = useMemo(() => {
    if (sourceFilter === "all") return allRuns;
    return allRuns.filter((r) => r.source === sourceFilter);
  }, [allRuns, sourceFilter]);

  const metrics = useMemo(() => {
    let passed = 0;
    let failed = 0;
    let totalTests = 0;
    for (const r of allRuns) {
      passed += r.passed;
      failed += r.failed;
      totalTests += r.total;
    }
    const passRate = totalTests > 0 ? Math.round((passed / totalTests) * 1000) / 10 : 0;
    return {
      totalExecutions: allRuns.length,
      passed,
      failed,
      passRate,
    };
  }, [allRuns]);

  if (!bundle) return null;

  const { project, latestReport, scripts } = bundle;
  const activeOutputTarget: "github" | "local_path" =
    outputTargetOverride ||
    project.settings?.codeOutputTarget ||
    (project.source_type === "local_path" ? "local_path" : "github");

  return (
    <div className="space-y-6">
      {/* Clean Vercel-Inspired Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Test Runs
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Execute tests, monitor results across Local, CLI, VS Code Extension, and MCP runs, investigate failures, and track GitHub bugs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              refreshBundle();
              loadExternalRuns();
            }}
            title="Refresh execution history"
            className="inline-flex items-center justify-center p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition ${
              showConfig
                ? "border-zinc-900 dark:border-zinc-100 bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Configuration</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() =>
              runAction("Executing Playwright tests and generating QA report...", async () => {
                await qaApi.executeAndReport(projectId);
                await Promise.all([refreshBundle(), loadExternalRuns()]);
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50 transition"
          >
            {busyAction ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            <span>Run Tests</span>
          </button>
        </div>
      </header>

      {/* Collapsible Execution Configuration Bar */}
      {showConfig && (
        <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-zinc-500">Output target</span>
              <select
                aria-label="Execution output target"
                value={activeOutputTarget}
                onChange={(e) =>
                  setOutputTargetOverride(e.target.value as "github" | "local_path")
                }
                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 text-xs"
              >
                <option value="github">GitHub Repository</option>
                <option value="local_path">Local Project Folder</option>
              </select>
            </div>

            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                runAction(
                  `Building Playwright scripts (${activeOutputTarget === "github" ? "GitHub" : "Local"})...`,
                  async () => {
                    await qaApi.generateScripts(projectId, { output_target: activeOutputTarget });
                    await refreshBundle();
                  }
                )
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-50 transition"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>{scripts.length ? "Rebuild Scripts" : "Build Scripts"}</span>
            </button>

            {project.source_type === "github" && scripts.length > 0 && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() =>
                  runAction("Pushing qa-automation/ branch to GitHub...", async () => {
                    const { gitSync } = await qaApi.syncGitHub(projectId);
                    setLastGitSync(gitSync);
                    await refreshBundle();
                  })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-50 transition"
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Push QA Branch</span>
              </button>
            )}
          </div>

          <Link
            href={`/projects/${projectId}/settings`}
            className="inline-flex items-center gap-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Playwright &amp; GitHub Settings</span>
          </Link>
        </section>
      )}

      {lastGitSync && (
        <div className="px-4 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="text-zinc-700 dark:text-zinc-300">
            <strong className="font-mono">{lastGitSync.branch || "Git Sync"}:</strong>{" "}
            {lastGitSync.message}
          </span>
          {lastGitSync.branchUrl && lastGitSync.pushed && (
            <a
              href={lastGitSync.branchUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-zinc-900 dark:text-zinc-100 font-medium hover:underline"
            >
              <span>View on GitHub</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {/* 4 Compact Summary Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#0a0a0a] px-4 py-3.5">
          <div className="text-xs text-zinc-500">Total Executions</div>
          <div className="mt-1.5 text-xl font-semibold font-mono text-zinc-900 dark:text-zinc-100">
            {metrics.totalExecutions}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#0a0a0a] px-4 py-3.5">
          <div className="text-xs text-zinc-500">Passed Tests</div>
          <div className="mt-1.5 text-xl font-semibold font-mono text-emerald-600 dark:text-emerald-400">
            {metrics.passed}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#0a0a0a] px-4 py-3.5">
          <div className="text-xs text-zinc-500">Failed Tests</div>
          <div className="mt-1.5 text-xl font-semibold font-mono text-rose-600 dark:text-rose-400">
            {metrics.failed}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#0a0a0a] px-4 py-3.5">
          <div className="text-xs text-zinc-500">Pass Rate</div>
          <div className="mt-1.5 text-xl font-semibold font-mono text-zinc-900 dark:text-zinc-100">
            {metrics.passRate}%
          </div>
          <div className="mt-2 h-1 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all"
              style={{ width: `${Math.min(100, metrics.passRate)}%` }}
            />
          </div>
        </div>
      </section>

      {/* Execution History Table */}
      <section className="rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#0a0a0a] overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Execution History
          </h2>

          <div className="flex flex-wrap items-center gap-1">
            {SOURCE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSourceFilter(f.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition ${
                  sourceFilter === f.id
                    ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black"
                    : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {loadingExternal && allRuns.length === 0 ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-zinc-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading test executions...</span>
          </div>
        ) : filteredRuns.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2.5">
            <Play className="w-7 h-7 text-zinc-400 mx-auto" />
            <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {allRuns.length === 0
                ? "No test executions yet"
                : "No executions match this source filter"}
            </h3>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              {allRuns.length === 0
                ? "Click Run Tests above, or run Playwright from your terminal or VS Code Extension to stream results here automatically."
                : "Select All Sources to view all recorded executions."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200/80 dark:border-zinc-800/80 text-[11px] font-medium text-zinc-500">
                  <th className="py-2.5 px-4">Run ID</th>
                  <th className="py-2.5 px-4">Source</th>
                  <th className="py-2.5 px-4">Date &amp; Time</th>
                  <th className="py-2.5 px-4">Passed / Failed / Skipped</th>
                  <th className="py-2.5 px-4">Duration</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right" aria-label="Open" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                {filteredRuns.map((run) => {
                  const srcMeta = getSourceMeta(run.source);
                  const isPassed = run.status === "passed";
                  return (
                    <tr
                      key={`${run.origin}-${run.id}`}
                      onClick={() => router.push(`/projects/${projectId}/runs/${run.id}`)}
                      className="group cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition"
                    >
                      <td className="py-3 px-4 font-mono font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                        {run.shortId}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium ${srcMeta.className}`}
                        >
                          {srcMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3 h-3 text-zinc-400" />
                          <span>{new Date(run.createdAt).toLocaleString()}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                          {run.passed}
                        </span>
                        <span className="text-zinc-400 mx-1">/</span>
                        <span className="text-rose-600 dark:text-rose-400 font-medium">
                          {run.failed}
                        </span>
                        <span className="text-zinc-400 mx-1">/</span>
                        <span className="text-zinc-500">{run.skipped}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                        {formatDuration(run.durationMs)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                              isPassed
                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {isPassed ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <XCircle className="w-3 h-3" />
                            )}
                            <span>
                              {run.status === "timed_out"
                                ? "Timed Out"
                                : isPassed
                                ? "Passed"
                                : "Failed"}
                            </span>
                          </span>

                          {run.issuesPending > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300">
                              <Bug className="w-3 h-3" />
                              <span>{run.issuesPending} review</span>
                            </span>
                          )}
                          {run.issuesCreated > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400">
                              <span>{run.issuesCreated} issue</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right text-zinc-400 group-hover:text-zinc-900 dark:group-hover:text-zinc-100">
                        <ChevronRight className="w-4 h-4 inline" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Collapsible Latest QA Release Summary (kept subtle and out of the way) */}
      {latestReport && (
        <section className="rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#0a0a0a] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowReportDrawer((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs hover:bg-zinc-50 dark:hover:bg-zinc-900/40 transition"
          >
            <div className="flex items-center gap-2.5">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                Latest Release Summary
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  latestReport.release_readiness === "READY"
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : latestReport.release_readiness === "CONDITIONAL"
                    ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                    : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                }`}
              >
                {latestReport.release_readiness} · {latestReport.coverage_score}% Coverage
              </span>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-zinc-400 transition-transform ${
                showReportDrawer ? "rotate-180" : ""
              }`}
            />
          </button>

          {showReportDrawer && (
            <div className="px-4 pb-4 pt-2 border-t border-zinc-200/70 dark:border-zinc-800/70 space-y-3 text-xs">
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {latestReport.executive_summary}
              </p>

              {latestReport.staged_github_issues.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800/70">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Staged Report Issues ({latestReport.staged_github_issues.length})
                  </div>
                  {latestReport.staged_github_issues.map((issue) => (
                    <div
                      key={issue.id}
                      className="py-2 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800/70 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="font-medium text-zinc-900 dark:text-zinc-100">
                        {issue.title}
                      </span>
                      <div className="flex items-center gap-2">
                        {issue.publishedUrl ? (
                          <a
                            href={issue.publishedUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium hover:underline"
                          >
                            <span>GitHub #{issue.issueNumber}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                await qaApi.toggleIssueApproval(
                                  projectId,
                                  latestReport.id,
                                  issue.id,
                                  !issue.approved
                                );
                                await refreshBundle();
                              }}
                              className="px-2.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-300"
                            >
                              {issue.approved ? "Approved" : "Approve"}
                            </button>
                            {issue.approved && (
                              <button
                                type="button"
                                onClick={() =>
                                  runAction("Publishing issue to GitHub...", async () => {
                                    await qaApi.publishGitHubIssue(
                                      projectId,
                                      latestReport.id,
                                      issue.id
                                    );
                                    await refreshBundle();
                                  })
                                }
                                className="px-2.5 py-1 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black text-[11px] font-medium"
                              >
                                Publish
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
