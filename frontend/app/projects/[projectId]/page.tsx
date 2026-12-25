"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Play,
  ScanSearch,
  GitBranch,
  FolderOpen,
  Code2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Bot,
  Activity,
  ShieldCheck,
  Clock,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Globe,
  FileText,
  ListChecks,
  Loader2,
} from "lucide-react";
import { qaApi } from "../../../lib/api";
import { useProjectWorkspace } from "../../../components/ProjectWorkspaceContext";

export default function ProjectOverviewPage() {
  const { projectId, bundle, agents, busyAction, refreshBundle, runAction } =
    useProjectWorkspace();
  const [showTechScan, setShowTechScan] = useState(false);

  if (!bundle) return null;

  const { project, latestScan, latestRun, latestReport, testCases, testRuns, approvals } = bundle;

  const allRuns = testRuns?.length ? testRuns : latestRun ? [latestRun] : [];
  const passedTests = latestRun?.passed_count ?? 0;
  const failedTests = latestRun?.failed_count ?? 0;
  const totalTests = latestRun?.total_tests ?? 0;
  const passRate = totalTests > 0 ? Math.round((passedTests / totalTests) * 100) : null;

  const coverageScore =
    latestReport?.coverage_score ??
    (testCases.length > 0 && latestScan?.existing_features.length
      ? Math.min(100, Math.round((testCases.length / Math.max(latestScan.existing_features.length * 2, 1)) * 100))
      : 0);

  const activeAgents = agents.filter((a) => a.is_active);
  const pendingApprovals = (approvals || []).filter((a) => a.status === "PENDING");

  const readiness = latestReport?.release_readiness;
  const readinessMeta =
    readiness === "READY"
      ? {
          label: "Ready to Release",
          badge: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
        }
      : readiness === "CONDITIONAL"
      ? {
          label: "Needs Review",
          badge: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30",
        }
      : readiness === "BLOCKED"
      ? {
          label: "Blocked",
          badge: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30",
        }
      : {
          label: "Not Evaluated",
          badge: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/30",
        };

  const handleScan = () =>
    runAction("Scanning codebase...", async () => {
      await qaApi.scanCodebase(projectId);
      await refreshBundle();
    });

  const handleRunTests = () =>
    runAction("Executing Playwright tests & compiling QA report...", async () => {
      await qaApi.executeAndReport(projectId);
      await refreshBundle();
    });

  const handleRunFullPipeline = () =>
    runAction("Running full QA orchestration pipeline...", async () => {
      await qaApi.runFullPipeline(projectId);
      await refreshBundle();
    });

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Overview
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            QA health, repository connection, scan status, and recent execution activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleScan}
            disabled={Boolean(busyAction)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-50 transition"
          >
            <ScanSearch className="w-3.5 h-3.5" />
            <span>{latestScan ? "Re-scan Repo" : "Scan Codebase"}</span>
          </button>

          <button
            type="button"
            onClick={handleRunTests}
            disabled={Boolean(busyAction)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-50 transition"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Run Tests</span>
          </button>

          <button
            type="button"
            onClick={handleRunFullPipeline}
            disabled={Boolean(busyAction)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50 transition"
          >
            {busyAction ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            <span>Run Full Pipeline</span>
          </button>
        </div>
      </div>

      {/* Pending Human Approvals Banner */}
      {pendingApprovals.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Action Required: {pendingApprovals.length} pending human approval(s)</span>
          </div>
          <div className="space-y-2">
            {pendingApprovals.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-zinc-900 dark:text-zinc-100">{item.title}</div>
                  <p className="text-[11px] text-zinc-500 mt-0.5">{item.summary}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      runAction("Approving & resuming pipeline...", async () => {
                        await qaApi.approveAndResume(projectId, item.id);
                        await refreshBundle();
                      })
                    }
                    disabled={Boolean(busyAction)}
                    className="px-3 py-1.5 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                  >
                    Approve &amp; Resume
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await qaApi.resolveApproval(projectId, item.id, "REJECTED");
                      await refreshBundle();
                    }}
                    className="px-3 py-1.5 rounded-md text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>QA Health</span>
            <ShieldCheck className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${readinessMeta.badge}`}
            >
              {readinessMeta.label}
            </span>
          </div>
          <p className="text-[11px] text-zinc-500">
            {latestReport
              ? `${latestReport.findings.length} finding(s) in latest report`
              : "Run tests to generate readiness verdict"}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Test Coverage</span>
            <ListChecks className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 font-mono">
            {coverageScore}%
          </div>
          <p className="text-[11px] text-zinc-500">
            {testCases.length} test case(s) • {bundle.scripts.length} automation file(s)
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Passed / Failed</span>
            <Activity className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="flex items-baseline gap-2.5 font-mono">
            <span className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400">
              {passedTests}
            </span>
            <span className="text-zinc-400">/</span>
            <span className="text-2xl font-semibold text-rose-600 dark:text-rose-400">
              {failedTests}
            </span>
            {passRate !== null && (
              <span className="text-xs text-zinc-500 ml-auto">{passRate}% pass</span>
            )}
          </div>
          <p className="text-[11px] text-zinc-500">
            {latestRun
              ? `Last run: ${new Date(latestRun.created_at).toLocaleString()}`
              : "No test executions yet"}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Latest Scan</span>
            <ScanSearch className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 font-mono">
            {latestScan ? `${latestScan.file_count} files` : "Not scanned"}
          </div>
          <p className="text-[11px] text-zinc-500">
            {latestScan
              ? `${latestScan.existing_features.length} features • ${latestScan.risk_areas.length} risks`
              : "Scan repository to map architecture"}
          </p>
        </div>
      </div>

      {/* Main GitHub-style Two-Column Grid (8 cols content + 4 cols About/Activity sidebar) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Main Column */}
        <div className="lg:col-span-8 space-y-6">
          {/* QA Health Summary & Executive Report */}
          {latestReport && (
            <section className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  QA Health Summary
                </h2>
                <Link
                  href={`/projects/${projectId}/runs`}
                  className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
                >
                  <span>Full Report</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {latestReport.executive_summary}
              </p>
              {latestReport.recommendations.length > 0 && (
                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
                  <div className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider mb-1.5">
                    Key Recommendations
                  </div>
                  <ul className="list-disc list-inside space-y-1 text-xs text-zinc-600 dark:text-zinc-400">
                    {latestReport.recommendations.slice(0, 4).map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* Codebase Scan Status */}
          <section className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Codebase Scan Status
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {latestScan
                    ? `Scanned ${latestScan.file_count} files on ${new Date(latestScan.created_at).toLocaleString()}`
                    : "No codebase scan recorded yet."}
                </p>
              </div>
              <button
                type="button"
                onClick={handleScan}
                disabled={Boolean(busyAction)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-200 disabled:opacity-50 transition"
              >
                <ScanSearch className="w-3.5 h-3.5" />
                <span>{latestScan ? "Scan Again" : "Run Scan"}</span>
              </button>
            </div>

            {latestScan ? (
              <div className="space-y-4">
                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  {latestScan.summary}
                </p>

                {latestScan.tech_stack.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {latestScan.tech_stack.map((tech, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800/80 bg-zinc-50/50 dark:bg-zinc-950/60">
                    <div className="font-medium text-zinc-900 dark:text-zinc-100 mb-2">
                      Detected Features ({latestScan.existing_features.length})
                    </div>
                    <ul className="list-disc list-inside space-y-1 text-zinc-600 dark:text-zinc-400">
                      {latestScan.existing_features.slice(0, 6).map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3.5 rounded-lg border border-rose-500/20 bg-rose-500/5">
                    <div className="font-medium text-rose-700 dark:text-rose-300 mb-2">
                      Risk Areas ({latestScan.risk_areas.length})
                    </div>
                    <ul className="list-disc list-inside space-y-1 text-rose-700/90 dark:text-rose-300/90">
                      {latestScan.risk_areas.slice(0, 6).map((risk, i) => (
                        <li key={i}>{risk}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setShowTechScan((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
                  >
                    {showTechScan ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {showTechScan ? "Hide" : "Inspect"} architecture details (
                      {latestScan.frontend_components.length} UI,{" "}
                      {latestScan.api_endpoints.length} APIs,{" "}
                      {latestScan.database_models.length} DB models)
                    </span>
                  </button>

                  {showTechScan && (
                    <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
                      <div className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 max-h-40 overflow-y-auto">
                        <div className="font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                          Frontend Components
                        </div>
                        {latestScan.frontend_components.map((c, i) => (
                          <div key={i} className="font-mono text-zinc-500 truncate">
                            {c.name}
                          </div>
                        ))}
                      </div>
                      <div className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 max-h-40 overflow-y-auto">
                        <div className="font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                          API Endpoints
                        </div>
                        {latestScan.api_endpoints.map((ep, i) => (
                          <div key={i} className="font-mono text-zinc-500 truncate">
                            {ep.method} {ep.endpoint}
                          </div>
                        ))}
                      </div>
                      <div className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 max-h-40 overflow-y-auto">
                        <div className="font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                          Database Models
                        </div>
                        {latestScan.database_models.map((m, i) => (
                          <div key={i} className="font-mono text-zinc-500 truncate">
                            {m.name}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-10 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-lg text-xs text-zinc-500">
                Run a codebase scan to detect UI components, API endpoints, database models, and risk areas.
              </div>
            )}
          </section>

          {/* Recent Executions */}
          <section className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800/90 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Recent Executions
              </h2>
              <Link
                href={`/projects/${projectId}/runs`}
                className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {allRuns.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">
                No Playwright test runs yet. Click <strong>Run Tests</strong> to execute your suite.
              </div>
            ) : (
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800/80">
                {allRuns.slice(0, 5).map((run, idx) => {
                  const pct =
                    run.total_tests > 0
                      ? Math.round((run.passed_count / run.total_tests) * 100)
                      : 0;
                  const allPassed = run.failed_count === 0 && run.total_tests > 0;
                  return (
                    <Link
                      key={run.id}
                      href={`/projects/${projectId}/runs`}
                      className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {allPassed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-zinc-900 dark:text-zinc-100">
                            Run #{allRuns.length - idx}{" "}
                            <span className="text-zinc-500 font-normal">
                              ({run.execution_mode === "playwright_live" ? "Playwright Live" : "Diagnostic"})
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-500 flex items-center gap-2 mt-0.5">
                            <Clock className="w-3 h-3" />
                            <span>{new Date(run.created_at).toLocaleString()}</span>
                            <span>•</span>
                            <span className="font-mono">{(run.duration_ms / 1000).toFixed(1)}s</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 font-mono text-[11px]">
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {run.passed_count} passed
                        </span>
                        <span className="text-rose-600 dark:text-rose-400">
                          {run.failed_count} failed
                        </span>
                        <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300">
                          {pct}%
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Sidebar (GitHub About + Agent Activity) */}
        <div className="lg:col-span-4 space-y-6">
          {/* Project & Repository Connection Info */}
          <section className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Project Info
              </h2>
              <Link
                href={`/projects/${projectId}/settings`}
                className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                Edit
              </Link>
            </div>

            {project.settings?.description && (
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {project.settings.description}
              </p>
            )}

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-zinc-100 dark:border-zinc-800/80">
                <span className="text-zinc-500">Connection</span>
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Connected
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-zinc-100 dark:border-zinc-800/80">
                <span className="text-zinc-500">Source</span>
                <span className="inline-flex items-center gap-1 font-mono text-zinc-800 dark:text-zinc-200">
                  {project.source_type === "github" ? (
                    <GitBranch className="w-3.5 h-3.5 text-zinc-400" />
                  ) : project.source_type === "local_path" ? (
                    <FolderOpen className="w-3.5 h-3.5 text-zinc-400" />
                  ) : (
                    <Code2 className="w-3.5 h-3.5 text-zinc-400" />
                  )}
                  {project.source_type === "github" ? project.branch || "main" : project.source_type}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-zinc-100 dark:border-zinc-800/80">
                <span className="text-zinc-500">Target URL</span>
                <span className="inline-flex items-center gap-1 font-mono text-zinc-800 dark:text-zinc-200 truncate max-w-[180px]">
                  <Globe className="w-3 h-3 text-zinc-400 shrink-0" />
                  <span className="truncate">{project.target_base_url}</span>
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 py-1.5">
                <span className="text-zinc-500">Requirements</span>
                <Link
                  href={`/projects/${projectId}/requirements`}
                  className="inline-flex items-center gap-1 font-mono text-zinc-800 dark:text-zinc-200 hover:underline"
                >
                  <FileText className="w-3 h-3 text-zinc-400" />
                  {bundle.requirements.length} doc(s)
                </Link>
              </div>
            </div>
          </section>

          {/* Agent Activity */}
          <section className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-zinc-400" />
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Agent Activity
                </h2>
              </div>
              <Link
                href={`/projects/${projectId}/agents`}
                className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                Configure
              </Link>
            </div>

            <div className="space-y-2">
              {agents.map((agent) => {
                const assignedTickets = bundle.tickets.filter(
                  (t) => t.assigned_agent_slug === agent.slug
                ).length;
                return (
                  <div
                    key={agent.id}
                    className="p-2.5 rounded-lg border border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/50 dark:bg-zinc-950/60 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            agent.is_active ? "bg-emerald-500" : "bg-zinc-400"
                          }`}
                        />
                        <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {agent.name}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 truncate pl-3 mt-0.5">
                        {agent.model} • {agent.thinking_effort}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                      {assignedTickets} task{assignedTickets === 1 ? "" : "s"}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="text-[11px] text-zinc-500 pt-1">
              {activeAgents.length} of {agents.length} agents enabled
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
