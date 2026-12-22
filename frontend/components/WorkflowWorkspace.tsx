"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  GitBranch,
  ScanSearch,
  FileUp,
  ListChecks,
  Code2,
  Kanban,
  ClipboardCheck,
  Play,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Trash2,
  FolderCode,
  Sparkles,
  ShieldAlert,
  ChevronRight,
} from "lucide-react";
import {
  qaApi,
  type DynamicAgent,
  type KanbanColumnId,
  type ProjectBundle,
  type ProjectRecord,
  type ProjectSourceType,
} from "../lib/api";
import KanbanBoard from "./KanbanBoard";

const WORKFLOW_STEPS = [
  {
    step: 1,
    title: "Connect project repository",
    tag: "Source code",
    desc: "Connect GitHub repository or provide the project source code.",
    icon: GitBranch,
  },
  {
    step: 2,
    title: "AI scans the entire codebase",
    tag: "Codebase analysis",
    desc: "Analyze frontend, backend, APIs, database, authentication, routes, components, and existing functionality.",
    icon: ScanSearch,
  },
  {
    step: 3,
    title: "Upload requirements document",
    tag: "Requirements input",
    desc: "Provide SRS, software requirements, user stories, or other project documentation.",
    icon: FileUp,
  },
  {
    step: 4,
    title: "Generate test cases",
    tag: "Test planning",
    desc: "AI identifies test scenarios, expected results, priorities, and test coverage.",
    icon: ListChecks,
  },
  {
    step: 5,
    title: "Generate E2E automation scripts",
    tag: "Test automation",
    desc: "Create Playwright test scripts based on the analyzed application and requirements.",
    icon: Code2,
  },
  {
    step: 6,
    title: "Populate Kanban board",
    tag: "Orchestration",
    desc: "Organize generated tasks and assign them to the appropriate AI agents.",
    icon: Kanban,
  },
  {
    step: 7,
    title: "Execute, review, and report",
    tag: "QA results",
    desc: "Run automated tests, investigate failures, review findings, and generate QA reports.",
    icon: ClipboardCheck,
  },
];

interface WorkflowWorkspaceProps {
  projects: ProjectRecord[];
  activeProjectId: string | null;
  bundle: ProjectBundle | null;
  agents: DynamicAgent[];
  onSelectProject: (projectId: string) => Promise<void>;
  onRefreshProjects: (selectId?: string) => Promise<void>;
  onRefreshBundle: () => Promise<void>;
  onOpenAgentStudio: () => void;
}

export default function WorkflowWorkspace({
  projects,
  activeProjectId,
  bundle,
  agents,
  onSelectProject,
  onRefreshProjects,
  onRefreshBundle,
  onOpenAgentStudio,
}: WorkflowWorkspaceProps) {
  const [activeStep, setActiveStep] = useState<number>(1);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  // Step 1: Connect Project Repo form (dynamic empty inputs — no hardcoded static project)
  const [projectName, setProjectName] = useState("");
  const [sourceType, setSourceType] = useState<ProjectSourceType>("github");
  const [repoUrl, setRepoUrl] = useState("");
  const [branch, setBranch] = useState("main");
  const [localPath, setLocalPath] = useState("");
  const [targetBaseUrl, setTargetBaseUrl] = useState("http://localhost:3000");
  const [inlineFilePath, setInlineFilePath] = useState("");
  const [inlineFileContent, setInlineFileContent] = useState("");

  // Step 3: Upload Requirements Document form
  const [reqTitle, setReqTitle] = useState("");
  const [reqDocType, setReqDocType] = useState("SRS");
  const [reqText, setReqText] = useState("");
  const [reqFile, setReqFile] = useState<File | null>(null);

  const runAction = async (label: string, fn: () => Promise<void>) => {
    setBusyAction(label);
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleConnectProject = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction("Connecting project repository...", async () => {
      const { project } = await qaApi.createProject({
        name: projectName,
        source_type: sourceType,
        repo_url: sourceType === "github" ? repoUrl : undefined,
        branch,
        local_path: sourceType === "local_path" ? localPath : undefined,
        target_base_url: targetBaseUrl,
        inline_files:
          sourceType === "inline_files"
            ? [{ path: inlineFilePath || "src/index.ts", content: inlineFileContent }]
            : [],
      });
      await onRefreshProjects(project.id);
      setActiveStep(2);
    });
  };

  const handleScanCodebase = async () => {
    if (!activeProjectId) return;
    await runAction("AI scanning entire codebase...", async () => {
      await qaApi.scanCodebase(activeProjectId);
      await onRefreshBundle();
    });
  };

  const handleUploadRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId) return;
    await runAction("Uploading requirements document...", async () => {
      if (reqFile) {
        const fd = new FormData();
        fd.append("file", reqFile);
        fd.append("title", reqTitle || reqFile.name);
        fd.append("doc_type", reqDocType);
        if (reqText.trim()) fd.append("content", reqText);
        await qaApi.uploadRequirementFile(activeProjectId, fd);
        setReqFile(null);
      } else {
        await qaApi.uploadRequirementText(activeProjectId, {
          title: reqTitle,
          doc_type: reqDocType,
          content: reqText,
        });
      }
      await onRefreshBundle();
    });
  };

  const handleGenerateTestCases = async () => {
    if (!activeProjectId) return;
    await runAction("Generating prioritized test cases...", async () => {
      await qaApi.generateTestCases(activeProjectId);
      await onRefreshBundle();
    });
  };

  const handleGenerateScripts = async () => {
    if (!activeProjectId) return;
    await runAction("Generating Playwright E2E scripts...", async () => {
      await qaApi.generateScripts(activeProjectId);
      await onRefreshBundle();
    });
  };

  const handlePopulateKanban = async () => {
    if (!activeProjectId) return;
    await runAction("Populating Kanban board & assigning agents...", async () => {
      await qaApi.populateKanban(activeProjectId);
      await onRefreshBundle();
    });
  };

  const handleExecuteAndReport = async () => {
    if (!activeProjectId) return;
    await runAction("Executing tests, investigating failures, and compiling QA report...", async () => {
      await qaApi.executeAndReport(activeProjectId);
      await onRefreshBundle();
    });
  };

  const handleRunFullPipeline = async () => {
    if (!activeProjectId) return;
    await runAction("Running complete 7-step PERN QA pipeline...", async () => {
      await qaApi.runFullPipeline(activeProjectId);
      await onRefreshBundle();
      setActiveStep(7);
    });
  };

  const handleMoveTicket = async (ticketId: string, columnId: KanbanColumnId) => {
    if (!activeProjectId) return;
    await qaApi.moveKanbanTicket(activeProjectId, ticketId, columnId);
    await onRefreshBundle();
  };

  const handleCopyCode = async (id: string, code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const currentProjectStep = bundle?.project.current_step || 0;
  const activeScript =
    bundle?.scripts.find((s) => s.id === selectedScriptId) || bundle?.scripts[0] || null;

  const getStageAgentSummary = (stage: string) => {
    const matched = agents.filter((a) => a.stage === stage && a.is_active);
    const rulesCount = matched.reduce(
      (sum, a) => sum + a.additional_instructions.filter((r) => r.enabled).length,
      0
    );
    return {
      names: matched.map((a) => a.name).join(", ") || "Default Agent",
      rulesCount,
    };
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar: Active Project + One-Click Full Pipeline */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center space-x-2">
            <FolderCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Active Project:</span>
          </div>
          {projects.length > 0 ? (
            <select
              value={activeProjectId || ""}
              onChange={(e) => onSelectProject(e.target.value)}
              className="text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Step {p.current_step}/7)
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400 italic">
              Connect your first repository in Step 1 below
            </span>
          )}
        </div>

        <div className="flex items-center space-x-2.5">
          <button
            onClick={onOpenAgentStudio}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Edit Agent Instructions</span>
          </button>

          {activeProjectId && (
            <button
              onClick={handleRunFullPipeline}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center space-x-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs disabled:opacity-50 transition"
            >
              {busyAction ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
              <span>Run Full Pipeline (Steps 2–7)</span>
            </button>
          )}
        </div>
      </div>

      {/* Busy / Error Banners */}
      {busyAction && (
        <div className="px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold flex items-center space-x-2.5">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
          <span>{busyAction}</span>
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-medium flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Pending Human Review / Approval Queue */}
      {activeProjectId &&
        bundle?.approvals &&
        bundle.approvals.some((a) => a.status === "PENDING") && (
          <div className="bg-amber-50/80 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center space-x-2 text-xs font-bold text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              <span>
                Pending Human Review / Approval (
                {bundle.approvals.filter((a) => a.status === "PENDING").length})
              </span>
            </div>
            {bundle.approvals
              .filter((a) => a.status === "PENDING")
              .map((item) => (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/70 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center space-x-2">
                      <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                        {item.approval_type}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </span>
                      <span className="text-[11px] text-slate-500">by {item.agent_name}</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      {item.summary}
                    </p>
                  </div>
                  <div className="flex items-center space-x-2 shrink-0">
                    <button
                      onClick={() =>
                        runAction("Approving & resuming pipeline...", async () => {
                          await qaApi.approveAndResume(activeProjectId, item.id);
                          await onRefreshBundle();
                        })
                      }
                      disabled={Boolean(busyAction)}
                      className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
                    >
                      Approve &amp; Continue Pipeline
                    </button>
                    <button
                      onClick={async () => {
                        await qaApi.resolveApproval(activeProjectId, item.id, "APPROVED");
                        await onRefreshBundle();
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      Approve Only
                    </button>
                    <button
                      onClick={async () => {
                        await qaApi.resolveApproval(activeProjectId, item.id, "REJECTED");
                        await onRefreshBundle();
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}

      {/* Main Layout: 7-Step Vertical Rail + Active Step Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7-Step Rail */}
        <div className="lg:col-span-4 space-y-2">
          {WORKFLOW_STEPS.map((item) => {
            const Icon = item.icon;
            const isSelected = activeStep === item.step;
            const isDone = currentProjectStep >= item.step && Boolean(activeProjectId);

            return (
              <button
                key={item.step}
                onClick={() => setActiveStep(item.step)}
                className={`w-full text-left p-3.5 rounded-xl border transition flex items-start space-x-3 ${
                  isSelected
                    ? "bg-white dark:bg-slate-900 border-blue-600 shadow-sm ring-1 ring-blue-600/20"
                    : "bg-white/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:bg-white dark:hover:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold ${
                    isSelected
                      ? "bg-blue-600 text-white"
                      : isDone
                      ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {isDone && !isSelected ? <CheckCircle2 className="w-4 h-4" /> : item.step}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{item.title}</span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                      {item.tag}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">{item.desc}</p>
                </div>
                <Icon
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    isSelected ? "text-blue-600" : "text-slate-400"
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Right Active Step Panel */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs min-h-[540px] dark:[&_h2]:text-slate-100 dark:[&_h4]:text-slate-200 dark:[&_label]:text-slate-300 dark:[&_input]:bg-slate-800 dark:[&_input]:border-slate-700 dark:[&_input]:text-slate-100 dark:[&_textarea]:bg-slate-800 dark:[&_textarea]:border-slate-700 dark:[&_textarea]:text-slate-100 dark:[&_select]:bg-slate-800 dark:[&_select]:border-slate-700 dark:[&_select]:text-slate-100">
          {/* STEP 1: CONNECT PROJECT REPOSITORY */}
          {activeStep === 1 && (
            <div className="space-y-5">
              <div className="border-b border-slate-100 pb-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                  Step 1 • Source code
                </span>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                  Connect project repository
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Connect a GitHub repository, point to a local project directory, or paste source files directly into PostgreSQL.
                </p>
              </div>

              <form onSubmit={handleConnectProject} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Project Name
                    </label>
                    <input
                      type="text"
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Target Application URL (for Playwright)
                    </label>
                    <input
                      type="text"
                      value={targetBaseUrl}
                      onChange={(e) => setTargetBaseUrl(e.target.value)}
                      placeholder="http://localhost:3000"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    />
                  </div>
                </div>

                {/* Source type toggle */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Source Code Provider
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "github", label: "GitHub Repository" },
                        { id: "local_path", label: "Local Directory Path" },
                        { id: "inline_files", label: "Paste Source Code" },
                      ] as const
                    ).map((opt) => (
                      <button
                        type="button"
                        key={opt.id}
                        onClick={() => setSourceType(opt.id)}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold border transition ${
                          sourceType === opt.id
                            ? "bg-blue-50 border-blue-600 text-blue-700"
                            : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {sourceType === "github" && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        GitHub Repository URL
                      </label>
                      <input
                        type="url"
                        value={repoUrl}
                        onChange={(e) => setRepoUrl(e.target.value)}
                        placeholder="https://github.com/org/repo"
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Branch</label>
                      <input
                        type="text"
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                )}

                {sourceType === "local_path" && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Absolute Local Source Directory
                    </label>
                    <input
                      type="text"
                      value={localPath}
                      onChange={(e) => setLocalPath(e.target.value)}
                      placeholder="C:\Website Projects\my-app"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                )}

                {sourceType === "inline_files" && (
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        File Path
                      </label>
                      <input
                        type="text"
                        value={inlineFilePath}
                        onChange={(e) => setInlineFilePath(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Source Code Snippet
                      </label>
                      <textarea
                        rows={6}
                        value={inlineFileContent}
                        onChange={(e) => setInlineFileContent(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-slate-50"
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end pt-2">
                  <button
                    type="submit"
                    disabled={Boolean(busyAction)}
                    className="inline-flex items-center space-x-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs disabled:opacity-50"
                  >
                    <span>Connect Repository & Continue</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* STEP 2: AI SCANS THE ENTIRE CODEBASE */}
          {activeStep === 2 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                    Step 2 • Codebase analysis
                  </span>
                  <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                    AI scans the entire codebase
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Active Agent:{" "}
                    <span className="font-semibold text-slate-900">
                      {getStageAgentSummary("codebase_scan").names}
                    </span>{" "}
                    (+{getStageAgentSummary("codebase_scan").rulesCount} custom rules)
                  </p>
                </div>

                <button
                  onClick={handleScanCodebase}
                  disabled={!activeProjectId || Boolean(busyAction)}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg disabled:opacity-50"
                >
                  <ScanSearch className="w-4 h-4" />
                  <span>{bundle?.latestScan ? "Re-Scan Codebase" : "Run Codebase Scan"}</span>
                </button>
              </div>

              {!activeProjectId ? (
                <EmptyProjectNotice onGoToStep1={() => setActiveStep(1)} />
              ) : bundle?.latestScan ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950 leading-relaxed">
                    <div className="font-bold mb-1">
                      Architectural Summary ({bundle.latestScan.file_count} files scanned)
                    </div>
                    {bundle.latestScan.summary}
                  </div>

                  {/* Tech Stack & Auth */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                      <h4 className="text-xs font-bold text-slate-800 mb-2">Detected Stack</h4>
                      <div className="flex flex-wrap gap-1.5">
                        {bundle.latestScan.tech_stack.map((t, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-white border border-slate-200 text-slate-700"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                      <h4 className="text-xs font-bold text-slate-800 mb-2">
                        Authentication & Security
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {bundle.latestScan.auth_mechanisms.map((a, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-amber-50 border border-amber-200 text-amber-800"
                          >
                            {a}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Frontend, APIs, DB Models */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <div className="p-3.5 rounded-xl border border-slate-200">
                      <h4 className="font-bold text-slate-800 mb-2">
                        Frontend Components ({bundle.latestScan.frontend_components.length})
                      </h4>
                      <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                        {bundle.latestScan.frontend_components.map((c, i) => (
                          <li key={i} className="text-[11px]">
                            <span className="font-semibold text-slate-900">{c.name}</span>
                            <div className="text-slate-500 font-mono text-[10px] truncate">
                              {c.path}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-3.5 rounded-xl border border-slate-200">
                      <h4 className="font-bold text-slate-800 mb-2">
                        API Endpoints ({bundle.latestScan.api_endpoints.length})
                      </h4>
                      <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                        {bundle.latestScan.api_endpoints.map((ep, i) => (
                          <li key={i} className="text-[11px] font-mono">
                            <span className="font-bold text-blue-700">{ep.method}</span>{" "}
                            <span className="text-slate-800">{ep.endpoint}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-3.5 rounded-xl border border-slate-200">
                      <h4 className="font-bold text-slate-800 mb-2">
                        Database Models ({bundle.latestScan.database_models.length})
                      </h4>
                      <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                        {bundle.latestScan.database_models.map((m, i) => (
                          <li key={i} className="text-[11px]">
                            <span className="font-mono font-semibold text-emerald-700">
                              {m.name}
                            </span>
                            <div className="text-[10px] text-slate-500">{m.file}</div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Risk Areas */}
                  <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/40">
                    <h4 className="text-xs font-bold text-rose-900 mb-2 flex items-center space-x-1.5">
                      <ShieldAlert className="w-4 h-4 text-rose-600" />
                      <span>Identified QA Risk Areas</span>
                    </h4>
                    <ul className="list-disc list-inside space-y-1 text-xs text-rose-900">
                      {bundle.latestScan.risk_areas.map((risk, i) => (
                        <li key={i}>{risk}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex justify-end">
                    <button
                      onClick={() => setActiveStep(3)}
                      className="inline-flex items-center space-x-1 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                    >
                      <span>Next: Upload Requirements</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-xl space-y-2">
                  <ScanSearch className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-500">
                    Click &ldquo;Run Codebase Scan&rdquo; to analyze frontend, backend, APIs, DB models, and auth flows.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: UPLOAD REQUIREMENTS DOCUMENT */}
          {activeStep === 3 && (
            <div className="space-y-5">
              <div className="border-b border-slate-100 pb-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                  Step 3 • Requirements input
                </span>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                  Upload requirements document
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Upload an SRS, user stories, PRD, or API specification file (`.md`, `.txt`, `.json`, `.csv`), or paste requirements directly.
                </p>
              </div>

              {!activeProjectId ? (
                <EmptyProjectNotice onGoToStep1={() => setActiveStep(1)} />
              ) : (
                <>
                  <form onSubmit={handleUploadRequirement} className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Document Title
                        </label>
                        <input
                          type="text"
                          value={reqTitle}
                          onChange={(e) => setReqTitle(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Document Type
                        </label>
                        <select
                          value={reqDocType}
                          onChange={(e) => setReqDocType(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="SRS">SRS</option>
                          <option value="User Stories">User Stories</option>
                          <option value="PRD">PRD</option>
                          <option value="API Spec">API Spec</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Attach Document File (Optional)
                      </label>
                      <input
                        type="file"
                        accept=".md,.txt,.json,.csv,.html,.xml"
                        onChange={(e) => setReqFile(e.target.files?.[0] || null)}
                        className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 border border-slate-200 rounded-lg p-1.5"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Requirements Content / User Stories
                      </label>
                      <textarea
                        rows={5}
                        value={reqText}
                        onChange={(e) => setReqText(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-slate-50/50"
                        placeholder="Paste functional requirements, acceptance criteria, or user stories..."
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <button
                        type="submit"
                        disabled={Boolean(busyAction)}
                        className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                      >
                        <FileUp className="w-4 h-4" />
                        <span>Save Requirements Document</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveStep(4)}
                        className="inline-flex items-center space-x-1 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                      >
                        <span>Next: Generate Test Cases</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </form>

                  {/* Stored Requirements List */}
                  <div className="pt-4 border-t border-slate-100 space-y-2.5">
                    <h4 className="text-xs font-bold text-slate-800">
                      Attached Documents ({bundle?.requirements.length || 0})
                    </h4>
                    {bundle?.requirements.map((doc) => (
                      <div
                        key={doc.id}
                        className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center space-x-2">
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-blue-100 text-blue-700">
                              {doc.doc_type}
                            </span>
                            <span className="text-xs font-bold text-slate-900">{doc.title}</span>
                          </div>
                          <p className="text-[11px] text-slate-600 mt-1 line-clamp-2 whitespace-pre-wrap">
                            {doc.content}
                          </p>
                        </div>
                        <button
                          onClick={async () => {
                            await qaApi.deleteRequirement(activeProjectId, doc.id);
                            await onRefreshBundle();
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                          title="Delete document"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* STEP 4: GENERATE TEST CASES */}
          {activeStep === 4 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                    Step 4 • Test planning
                  </span>
                  <h2 className="text-xl font-bold text-slate-900 mt-0.5">Generate test cases</h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Active Agent:{" "}
                    <span className="font-semibold text-slate-900">
                      {getStageAgentSummary("test_planning").names}
                    </span>{" "}
                    (+{getStageAgentSummary("test_planning").rulesCount} custom rules)
                  </p>
                </div>

                <div className="flex items-center space-x-2">
                  <Link
                    href="/test-cases"
                    className="inline-flex items-center space-x-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <span>Open Full Table &amp; CSV</span>
                  </Link>
                  <button
                    onClick={handleGenerateTestCases}
                    disabled={!activeProjectId || Boolean(busyAction)}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                  >
                    <ListChecks className="w-4 h-4" />
                    <span>
                      {bundle?.testCases.length ? "Regenerate Test Cases" : "Generate Test Cases"}
                    </span>
                  </button>
                </div>
              </div>

              {!activeProjectId ? (
                <EmptyProjectNotice onGoToStep1={() => setActiveStep(1)} />
              ) : bundle?.testCases.length ? (
                <div className="space-y-3">
                  {bundle.testCases.map((tc) => (
                    <div
                      key={tc.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                          <span className="px-2 py-0.5 text-[11px] font-mono font-bold rounded bg-slate-900 text-white">
                            {tc.code}
                          </span>
                          <span className="text-xs font-bold text-slate-900">{tc.title}</span>
                        </div>
                        <div className="flex items-center space-x-1.5">
                          <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-blue-50 text-blue-700 border border-blue-200">
                            {tc.coverage_area}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded ${
                              tc.priority === "Critical"
                                ? "bg-rose-100 text-rose-700"
                                : tc.priority === "High"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {tc.priority}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-600">{tc.description}</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 text-[11px]">
                        <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                          <div className="font-bold text-slate-700 mb-1">Steps</div>
                          <ol className="list-decimal list-inside space-y-0.5 text-slate-600">
                            {tc.steps.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ol>
                        </div>
                        <div className="bg-emerald-50/60 p-2.5 rounded-lg border border-emerald-200">
                          <div className="font-bold text-emerald-900 mb-1">Expected Result</div>
                          <p className="text-emerald-800">{tc.expected_result}</p>
                        </div>
                      </div>
                    </div>
                  ))}

                  <div className="flex justify-end pt-2">
                    <button
                      onClick={() => setActiveStep(5)}
                      className="inline-flex items-center space-x-1 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                    >
                      <span>Next: Generate Playwright Scripts</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-xl space-y-2">
                  <ListChecks className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-500">
                    Click &ldquo;Generate Test Cases&rdquo; to create prioritized scenarios from your codebase scan and requirements.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* STEP 5: GENERATE E2E AUTOMATION SCRIPTS */}
          {activeStep === 5 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
                    Step 5 • Test automation
                  </span>
                  <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                    Generate E2E automation scripts
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Active Agent:{" "}
                    <span className="font-semibold text-slate-900">
                      {getStageAgentSummary("test_automation").names}
                    </span>{" "}
                    (+{getStageAgentSummary("test_automation").rulesCount} custom rules)
                  </p>
                </div>

                <button
                  onClick={handleGenerateScripts}
                  disabled={!activeProjectId || Boolean(busyAction)}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg disabled:opacity-50"
                >
                  <Code2 className="w-4 h-4" />
                  <span>
                    {bundle?.scripts.length ? "Regenerate Scripts" : "Generate Playwright Scripts"}
                  </span>
                </button>
              </div>

              {!activeProjectId ? (
                <EmptyProjectNotice onGoToStep1={() => setActiveStep(1)} />
              ) : bundle?.scripts.length ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {bundle.scripts.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => setSelectedScriptId(s.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition ${
                          activeScript?.id === s.id
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {s.file_name}
                      </button>
                    ))}
                  </div>

                  {activeScript && (
                    <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
                      <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-xs text-slate-300">
                        <span className="font-mono font-semibold">
                          {activeScript.file_name} • rev {activeScript.revision}
                        </span>
                        <button
                          onClick={() => handleCopyCode(activeScript.id, activeScript.code)}
                          className="inline-flex items-center space-x-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                        >
                          {copiedId === activeScript.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === activeScript.id ? "Copied" : "Copy"}</span>
                        </button>
                      </div>
                      <pre className="p-4 text-[11px] font-mono text-slate-100 overflow-x-auto leading-relaxed max-h-[380px]">
                        {activeScript.code}
                      </pre>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      onClick={() => setActiveStep(6)}
                      className="inline-flex items-center space-x-1 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                    >
                      <span>Next: Populate Kanban Board</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-xl space-y-2">
                  <Code2 className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-500">
                    Generate Playwright TypeScript specs & Page Object Model classes grounded in your test cases.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* STEP 6: POPULATE KANBAN BOARD */}
          {activeStep === 6 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-purple-600">
                    Step 6 • Orchestration
                  </span>
                  <h2 className="text-xl font-bold text-slate-900 mt-0.5">Populate Kanban board</h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Organize codebase findings, test cases, Playwright scripts, and execution runs into assigned agent tickets.
                  </p>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={handlePopulateKanban}
                    disabled={!activeProjectId || Boolean(busyAction)}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg disabled:opacity-50"
                  >
                    <Kanban className="w-4 h-4" />
                    <span>Populate Kanban Board</span>
                  </button>
                  <button
                    onClick={() => setActiveStep(7)}
                    className="inline-flex items-center space-x-1 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                  >
                    <span>Step 7</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {!activeProjectId ? (
                <EmptyProjectNotice onGoToStep1={() => setActiveStep(1)} />
              ) : (
                <KanbanBoard
                  tickets={bundle?.tickets || []}
                  onMoveTicket={handleMoveTicket}
                  onSyncBoard={handlePopulateKanban}
                  syncing={Boolean(busyAction)}
                />
              )}
            </div>
          )}

          {/* STEP 7: EXECUTE, REVIEW, AND REPORT */}
          {activeStep === 7 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">
                    Step 7 • QA results
                  </span>
                  <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                    Execute, review, and report
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Runs Playwright scripts with self-healing retries, investigates failures, and generates an executive QA report with staged GitHub issues.
                  </p>
                </div>

                <button
                  onClick={handleExecuteAndReport}
                  disabled={!activeProjectId || Boolean(busyAction)}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Execute & Generate Report</span>
                </button>
              </div>

              {!activeProjectId ? (
                <EmptyProjectNotice onGoToStep1={() => setActiveStep(1)} />
              ) : bundle?.latestRun && bundle?.latestReport ? (
                (() => {
                  const allRuns = bundle.testRuns?.length ? bundle.testRuns : [bundle.latestRun];
                  const activeRun =
                    allRuns.find((r) => r.id === selectedRunId) || bundle.latestRun;
                  const activeRunIdx = allRuns.findIndex((r) => r.id === activeRun.id);
                  const prevRun = allRuns[activeRunIdx + 1];
                  const activePassRate =
                    activeRun.total_tests > 0
                      ? Math.round((activeRun.passed_count / activeRun.total_tests) * 100)
                      : 0;
                  const prevPassRate =
                    prevRun && prevRun.total_tests > 0
                      ? Math.round((prevRun.passed_count / prevRun.total_tests) * 100)
                      : null;
                  const delta = prevPassRate !== null ? activePassRate - prevPassRate : null;

                  return (
                    <div className="space-y-5">
                      {/* Run History Selector & Pass-Rate Trend */}
                      {allRuns.length > 1 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-slate-700 dark:text-slate-300">
                              Run History ({allRuns.length}):
                            </span>
                            <select
                              value={activeRun.id}
                              onChange={(e) => setSelectedRunId(e.target.value)}
                              className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono"
                            >
                              {allRuns.map((run, idx) => (
                                <option key={run.id} value={run.id}>
                                  #{allRuns.length - idx} — {run.status} ({run.passed_count}/
                                  {run.total_tests}) • {new Date(run.created_at).toLocaleString()}
                                </option>
                              ))}
                            </select>
                          </div>
                          {delta !== null && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                delta > 0
                                  ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                                  : delta < 0
                                  ? "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
                                  : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                              }`}
                            >
                              Trend vs prev: {delta > 0 ? `+${delta}%` : `${delta}%`}
                            </span>
                          )}
                        </div>
                      )}

                      {/* KPI Summary Cards */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                          <div className="text-[11px] text-slate-500 font-semibold">Release Gate</div>
                          <div
                            className={`text-base font-extrabold mt-0.5 ${
                              bundle.latestReport.release_readiness === "READY"
                                ? "text-emerald-600"
                                : bundle.latestReport.release_readiness === "CONDITIONAL"
                                ? "text-amber-600"
                                : "text-rose-600"
                            }`}
                          >
                            {bundle.latestReport.release_readiness}
                          </div>
                        </div>
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                          <div className="text-[11px] text-slate-500 font-semibold">
                            Passed / Total ({activePassRate}%)
                          </div>
                          <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 mt-0.5">
                            {activeRun.passed_count} / {activeRun.total_tests}
                          </div>
                        </div>
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                          <div className="text-[11px] text-slate-500 font-semibold">Runner Mode</div>
                          <div className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400 mt-1">
                            {activeRun.execution_mode === "playwright_live"
                              ? "Playwright Live"
                              : "Diagnostic"}
                          </div>
                        </div>
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                          <div className="text-[11px] text-slate-500 font-semibold">
                            Auto-Heal Retries
                          </div>
                          <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 mt-0.5">
                            {activeRun.retries_used}
                          </div>
                        </div>
                      </div>

                      {/* Executive Summary */}
                      <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-950 dark:text-emerald-200 leading-relaxed">
                        <div className="font-bold mb-1">Executive QA Summary</div>
                        {bundle.latestReport.executive_summary}
                      </div>

                      {/* Test Execution Results */}
                      <div className="space-y-2">
                        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          Test Execution Results
                        </h4>
                        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                          {activeRun.results.map((r, i) => (
                            <div
                              key={i}
                              className="px-3.5 py-2.5 bg-white dark:bg-slate-900 flex items-center justify-between text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {r.testTitle}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500">
                                  {r.scriptFileName}
                                </div>
                              </div>
                              <div className="flex items-center space-x-2 shrink-0">
                                <span className="text-[11px] text-slate-400">
                                  {(r.durationMs / 1000).toFixed(2)}s
                                </span>
                                <span
                                  className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded ${
                                    r.status === "passed"
                                      ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                                      : "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
                                  }`}
                                >
                                  {r.status}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Live Execution Log & Failure Artifacts */}
                      {activeRun.execution_log && (
                        <div className="space-y-1.5">
                          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            Playwright Execution Log
                          </h4>
                          <pre className="p-3.5 bg-slate-950 text-slate-200 rounded-xl text-[11px] font-mono overflow-x-auto max-h-44 whitespace-pre-wrap">
                            {activeRun.execution_log}
                          </pre>
                        </div>
                      )}

                      {activeRun.artifacts && activeRun.artifacts.length > 0 && (
                        <div className="space-y-1.5">
                          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            Captured Failure Artifacts ({activeRun.artifacts.length})
                          </h4>
                          <div className="flex flex-wrap gap-2">
                            {activeRun.artifacts.map((art, i) => (
                              <a
                                key={i}
                                href={qaApi.artifactUrl(activeProjectId, art.relativePath)}
                                target="_blank"
                                rel="noreferrer"
                                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                {art.kind}: {art.name}
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Recommendations */}
                      {bundle.latestReport.recommendations.length > 0 && (
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-1.5">
                          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            Recommendations
                          </h4>
                          <ul className="list-disc list-inside text-xs text-slate-700 dark:text-slate-300 space-y-1">
                            {bundle.latestReport.recommendations.map((rec, i) => (
                              <li key={i}>{rec}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Staged GitHub Issues (Human Approval + One-Click Publish) */}
                      {bundle.latestReport.staged_github_issues.length > 0 && (
                        <div className="space-y-2.5">
                          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            Staged GitHub Issues (Human Approval Required)
                          </h4>
                          {bundle.latestReport.staged_github_issues.map((issue) => (
                            <div
                              key={issue.id}
                              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                  {issue.title}
                                </span>
                                <div className="flex items-center space-x-2">
                                  <button
                                    onClick={async () => {
                                      await qaApi.toggleIssueApproval(
                                        activeProjectId,
                                        bundle.latestReport!.id,
                                        issue.id,
                                        !issue.approved
                                      );
                                      await onRefreshBundle();
                                    }}
                                    className={`px-3 py-1 rounded-lg text-[11px] font-semibold border transition ${
                                      issue.approved
                                        ? "bg-emerald-600 text-white border-emerald-600"
                                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700"
                                    }`}
                                  >
                                    {issue.approved ? "Approved" : "Approve Issue"}
                                  </button>

                                  {issue.publishedUrl ? (
                                    <a
                                      href={issue.publishedUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 dark:bg-blue-600 text-white"
                                    >
                                      GitHub #{issue.issueNumber} ↗
                                    </a>
                                  ) : (
                                    issue.approved && (
                                      <button
                                        onClick={() =>
                                          runAction("Publishing issue to GitHub...", async () => {
                                            await qaApi.publishGitHubIssue(
                                              activeProjectId,
                                              bundle.latestReport!.id,
                                              issue.id
                                            );
                                            await onRefreshBundle();
                                          })
                                        }
                                        disabled={Boolean(busyAction)}
                                        className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
                                      >
                                        Publish to GitHub
                                      </button>
                                    )
                                  )}
                                </div>
                              </div>
                              <pre className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                                {issue.body}
                              </pre>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-xl space-y-2">
                  <ClipboardCheck className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-500">
                    Click &ldquo;Execute &amp; Generate Report&rdquo; to run Playwright checks, investigate failures, and produce your release QA report.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyProjectNotice({ onGoToStep1 }: { onGoToStep1: () => void }) {
  return (
    <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-xl space-y-3">
      <p className="text-xs text-slate-600 font-medium">
        No project repository connected yet. Start with Step 1 to connect a repo or source code.
      </p>
      <button
        onClick={onGoToStep1}
        className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
      >
        Go to Step 1
      </button>
    </div>
  );
}
