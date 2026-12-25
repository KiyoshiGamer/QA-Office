"use client";

import React, { useState } from "react";
import {
  Play,
  Code2,
  GitBranch,
  CheckCircle2,
  XCircle,
  Clock,
  FileCode2,
  Copy,
  Check,
  Terminal,
  Image as ImageIcon,
  ShieldCheck,
  ExternalLink,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
} from "lucide-react";
import { qaApi, type GitSyncResult } from "../../../../lib/api";
import { useProjectWorkspace } from "../../../../components/ProjectWorkspaceContext";

export default function ProjectRunsAndReportsPage() {
  const { projectId, bundle, busyAction, refreshBundle, runAction } = useProjectWorkspace();
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(null);
  const [showScripts, setShowScripts] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastGitSync, setLastGitSync] = useState<GitSyncResult | null>(null);
  const [outputTargetOverride, setOutputTargetOverride] = useState<"github" | "local_path" | null>(null);

  if (!bundle) return null;

  const { project, latestRun, testRuns, latestReport, scripts } = bundle;
  const activeOutputTarget: "github" | "local_path" =
    outputTargetOverride ||
    project.settings?.codeOutputTarget ||
    (project.source_type === "local_path" ? "local_path" : "github");
  const allRuns = testRuns?.length ? testRuns : latestRun ? [latestRun] : [];
  const activeRun = allRuns.find((r) => r.id === selectedRunId) || allRuns[0] || null;
  const activeScript = scripts.find((s) => s.id === selectedScriptId) || scripts[0] || null;

  const skippedCount = activeRun
    ? Math.max(0, activeRun.total_tests - activeRun.passed_count - activeRun.failed_count)
    : 0;

  const screenshots = (activeRun?.artifacts || []).filter((a) => a.kind === "screenshot");
  const otherArtifacts = (activeRun?.artifacts || []).filter((a) => a.kind !== "screenshot");

  const handleCopy = async (id: string, code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Test Runs &amp; Reports
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Playwright execution history, failure investigations, screenshots, logs, and release readiness reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Code output target"
            value={activeOutputTarget}
            onChange={(e) =>
              setOutputTargetOverride(e.target.value as "github" | "local_path")
            }
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-700 dark:text-zinc-200"
          >
            <option value="github">Target: GitHub</option>
            <option value="local_path">Target: Local Folder</option>
          </select>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() =>
              runAction(
                `Generating Playwright scripts (${activeOutputTarget === "github" ? "GitHub" : "Local Folder"})...`,
                async () => {
                  await qaApi.generateScripts(projectId, {
                    output_target: activeOutputTarget,
                  });
                  await refreshBundle();
                }
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-50 transition"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{scripts.length ? "Rebuild Scripts" : "Build Scripts"}</span>
          </button>

          {project.source_type === "github" && scripts.length > 0 && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                runAction("Committing & pushing qa-automation/ branch to GitHub...", async () => {
                  const { gitSync } = await qaApi.syncGitHub(projectId);
                  setLastGitSync(gitSync);
                  await refreshBundle();
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-50 transition"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Push QA Branch</span>
            </button>
          )}

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() =>
              runAction("Executing Playwright tests and generating QA report...", async () => {
                await qaApi.executeAndReport(projectId);
                await refreshBundle();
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
      </div>

      {/* Git Sync Result */}
      {lastGitSync && (
        <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300">
            <GitBranch className="w-4 h-4 text-blue-500 shrink-0" />
            <span>
              <strong className="font-mono">{lastGitSync.branch || "Git Sync"}:</strong>{" "}
              {lastGitSync.message}
              {lastGitSync.commitSha ? ` (${lastGitSync.commitSha})` : ""}
            </span>
          </div>
          {lastGitSync.branchUrl && lastGitSync.pushed && (
            <a
              href={lastGitSync.branchUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black text-[11px] font-medium"
            >
              <span>View on GitHub</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {/* Main Split: Execution History Sidebar + Active Run / Report Details */}
      {allRuns.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-12 text-center space-y-3">
          <Play className="w-8 h-8 text-zinc-400 mx-auto" />
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            No test runs recorded yet
          </h2>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            Click <strong>Run Tests</strong> above to execute Playwright tests, capture logs and screenshots, and compile a QA release report.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Execution History */}
          <aside className="lg:col-span-4 rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Execution History ({allRuns.length})
              </span>
            </div>
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800/80 max-h-[540px] overflow-y-auto">
              {allRuns.map((run, idx) => {
                const isSelected = activeRun?.id === run.id;
                const allPassed = run.failed_count === 0 && run.total_tests > 0;
                return (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => setSelectedRunId(run.id)}
                    className={`w-full text-left px-4 py-3 flex items-start justify-between gap-2 transition text-xs ${
                      isSelected
                        ? "bg-zinc-100 dark:bg-zinc-900"
                        : "hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {allPassed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-zinc-900 dark:text-zinc-100">
                          Run #{allRuns.length - idx}
                        </div>
                        <div className="text-[11px] text-zinc-500 flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3" />
                          <span>{new Date(run.created_at).toLocaleString()}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono text-[11px] shrink-0">
                      <div className="text-emerald-600 dark:text-emerald-400">
                        {run.passed_count}P /{" "}
                        <span className="text-rose-600 dark:text-rose-400">
                          {run.failed_count}F
                        </span>
                      </div>
                      <div className="text-zinc-500">{(run.duration_ms / 1000).toFixed(1)}s</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right: Active Run & Report */}
          <div className="lg:col-span-8 space-y-5">
            {activeRun && (
              <>
                {/* Metrics Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-3.5">
                    <div className="text-[11px] text-zinc-500">Passed</div>
                    <div className="text-xl font-semibold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {activeRun.passed_count}
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-3.5">
                    <div className="text-[11px] text-zinc-500">Failed</div>
                    <div className="text-xl font-semibold font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                      {activeRun.failed_count}
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-3.5">
                    <div className="text-[11px] text-zinc-500">Skipped</div>
                    <div className="text-xl font-semibold font-mono text-zinc-600 dark:text-zinc-400 mt-0.5">
                      {skippedCount}
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-3.5">
                    <div className="text-[11px] text-zinc-500">Duration</div>
                    <div className="text-xl font-semibold font-mono text-zinc-900 dark:text-zinc-100 mt-0.5">
                      {(activeRun.duration_ms / 1000).toFixed(1)}s
                    </div>
                  </div>
                </div>

                {/* Playwright Results Table */}
                <section className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] overflow-hidden">
                  <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                    <h2 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Playwright Results ({activeRun.results.length})
                    </h2>
                    <span className="text-[11px] font-mono text-zinc-500">
                      {activeRun.execution_mode}
                    </span>
                  </div>
                  <div className="divide-y divide-zinc-200 dark:divide-zinc-800/80">
                    {activeRun.results.map((r, i) => (
                      <div key={i} className="px-4 py-3 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-medium text-zinc-900 dark:text-zinc-100">
                              {r.testTitle}
                            </span>
                            <span className="ml-2 text-[11px] font-mono text-zinc-500">
                              {r.scriptFileName}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] font-mono text-zinc-500">
                              {r.durationMs}ms
                            </span>
                            <span
                              className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded ${
                                r.status === "passed"
                                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                  : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {r.status}
                            </span>
                          </div>
                        </div>
                        {r.errorMessage && (
                          <pre className="p-2.5 rounded-lg bg-rose-500/5 border border-rose-500/20 text-[11px] font-mono text-rose-600 dark:text-rose-300 overflow-x-auto whitespace-pre-wrap">
                            {r.errorMessage}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                {/* Failure Investigations */}
                {activeRun.investigations && activeRun.investigations.length > 0 && (
                  <section className="rounded-xl border border-amber-500/30 bg-white dark:bg-[#0a0a0a] p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="w-4 h-4" />
                      <span>AI Failure Investigations ({activeRun.investigations.length})</span>
                    </div>
                    <div className="space-y-2.5">
                      {activeRun.investigations.map((inv, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
                              {inv.scriptFileName}
                            </span>
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-amber-500/10 text-amber-600 dark:text-amber-400">
                              {inv.category}
                            </span>
                          </div>
                          <p className="text-zinc-600 dark:text-zinc-400">
                            <strong>Root Cause:</strong> {inv.rootCause}
                          </p>
                          <p className="text-zinc-600 dark:text-zinc-400">
                            <strong>Suggested Fix:</strong> {inv.suggestedFix}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Screenshots & Execution Logs */}
                {(screenshots.length > 0 || otherArtifacts.length > 0 || activeRun.execution_log) && (
                  <section className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-4 space-y-4">
                    <h2 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                      <Terminal className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Screenshots &amp; Execution Logs</span>
                    </h2>

                    {screenshots.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>Screenshots ({screenshots.length})</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {screenshots.map((art, i) => {
                            const url = qaApi.artifactUrl(projectId, art.relativePath);
                            return (
                              <a
                                key={i}
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                                className="group rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden bg-zinc-950 block"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={url}
                                  alt={art.name}
                                  className="w-full h-36 object-cover group-hover:opacity-90 transition"
                                />
                                <div className="px-2.5 py-1.5 text-[11px] font-mono text-zinc-400 truncate border-t border-zinc-800">
                                  {art.name}
                                </div>
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {otherArtifacts.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {otherArtifacts.map((art, i) => (
                          <a
                            key={i}
                            href={qaApi.artifactUrl(projectId, art.relativePath)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-mono text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                          >
                            <span>{art.name}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ))}
                      </div>
                    )}

                    {activeRun.execution_log && (
                      <pre className="p-3.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-200 text-[11px] font-mono overflow-x-auto max-h-64 whitespace-pre-wrap">
                        {activeRun.execution_log}
                      </pre>
                    )}
                  </section>
                )}
              </>
            )}

            {/* Generated QA Report & Staged GitHub Issues */}
            {latestReport && (
              <section className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-zinc-400" />
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Generated QA Report
                    </h2>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                      latestReport.release_readiness === "READY"
                        ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                        : latestReport.release_readiness === "CONDITIONAL"
                        ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                        : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                    }`}
                  >
                    {latestReport.release_readiness} • {latestReport.coverage_score}% Coverage
                  </span>
                </div>

                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  {latestReport.executive_summary}
                </p>

                {latestReport.staged_github_issues.length > 0 && (
                  <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                    <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Staged GitHub Issues ({latestReport.staged_github_issues.length})
                    </h3>
                    {latestReport.staged_github_issues.map((issue) => (
                      <div
                        key={issue.id}
                        className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-zinc-900 dark:text-zinc-100">
                            {issue.title}
                          </div>
                          <div className="text-[11px] text-zinc-500 mt-0.5">
                            Severity: {issue.severity}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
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
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition ${
                              issue.approved
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                            }`}
                          >
                            {issue.approved ? "Approved" : "Approve"}
                          </button>

                          {issue.publishedUrl ? (
                            <a
                              href={issue.publishedUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black"
                            >
                              <span>GitHub #{issue.issueNumber}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            issue.approved && (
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
                                className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-blue-600 hover:bg-blue-700 text-white"
                              >
                                Publish to GitHub
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      )}

      {/* Collapsible Playwright Automation Suite Explorer */}
      {scripts.length > 0 && (
        <section className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowScripts((v) => !v)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition"
          >
            <span className="flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-zinc-400" />
              <span>Generated Playwright Suite — qa-automation/ ({scripts.length} files)</span>
            </span>
            {showScripts ? (
              <ChevronUp className="w-4 h-4 text-zinc-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-zinc-400" />
            )}
          </button>

          {showScripts && (
            <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-2 max-h-[380px] overflow-y-auto space-y-1">
                {scripts.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedScriptId(s.id)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-md text-[11px] font-mono truncate transition ${
                      activeScript?.id === s.id
                        ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black font-medium"
                        : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-900"
                    }`}
                  >
                    {s.file_name}
                  </button>
                ))}
              </div>

              {activeScript && (
                <div className="md:col-span-8 rounded-lg overflow-hidden border border-zinc-800 bg-zinc-950">
                  <div className="px-3.5 py-2 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-xs text-zinc-300">
                    <span className="font-mono truncate">
                      qa-automation/{activeScript.file_name}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(activeScript.id, activeScript.code)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px]"
                    >
                      {copiedId === activeScript.id ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedId === activeScript.id ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="p-4 text-[11px] font-mono text-zinc-200 overflow-x-auto max-h-[340px]">
                    {activeScript.code}
                  </pre>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
