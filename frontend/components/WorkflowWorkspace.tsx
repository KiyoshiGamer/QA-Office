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
  ChevronRight,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  qaApi,
  type DynamicAgent,
  type GitSyncResult,
  type KanbanColumnId,
  type ProjectBundle,
  type ProjectRecord,
  type ProjectSourceType,
} from "../lib/api";
import KanbanBoard from "./KanbanBoard";

const WORKFLOW_STEPS = [
  {
    step: 1,
    title: "Connect your project",
    desc: "Link a GitHub repository or local folder.",
    icon: GitBranch,
  },
  {
    step: 2,
    title: "Scan your app",
    desc: "AI learns your pages, features, and risks.",
    icon: ScanSearch,
  },
  {
    step: 3,
    title: "Add requirements",
    desc: "Upload a document or describe what it should do.",
    icon: FileUp,
  },
  {
    step: 4,
    title: "Create test cases",
    desc: "AI writes a checklist of what to test.",
    icon: ListChecks,
  },
  {
    step: 5,
    title: "Build automated tests",
    desc: "AI creates Playwright browser tests.",
    icon: Code2,
  },
  {
    step: 6,
    title: "View task board",
    desc: "See all tasks organized by stage.",
    icon: Kanban,
  },
  {
    step: 7,
    title: "Run & get QA report",
    desc: "Run tests and see if the app is ready.",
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
  const [lastGitSync, setLastGitSync] = useState<GitSyncResult | null>(null);

  // Progressive disclosure toggles so non-tech users aren't overwhelmed
  const [showTechScan, setShowTechScan] = useState(false);
  const [showScriptCode, setShowScriptCode] = useState(false);
  const [showTechLogs, setShowTechLogs] = useState(false);

  // Step 1: Connect Project Repo form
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
    await runAction("Connecting your project...", async () => {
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
    await runAction("Scanning your app...", async () => {
      await qaApi.scanCodebase(activeProjectId);
      await onRefreshBundle();
    });
  };

  const handleUploadRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId) return;
    await runAction("Saving requirements...", async () => {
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
          title: reqTitle || "Requirements",
          doc_type: reqDocType,
          content: reqText,
        });
      }
      setReqTitle("");
      setReqText("");
      await onRefreshBundle();
    });
  };

  const handleGenerateTestCases = async () => {
    if (!activeProjectId) return;
    await runAction("Creating test cases...", async () => {
      await qaApi.generateTestCases(activeProjectId);
      await onRefreshBundle();
    });
  };

  const handleGenerateScripts = async () => {
    if (!activeProjectId) return;
    await runAction("Building automated browser tests & syncing GitHub branch...", async () => {
      await qaApi.generateScripts(activeProjectId);
      await onRefreshBundle();
    });
  };

  const handleSyncGitHub = async () => {
    if (!activeProjectId) return;
    await runAction("Creating QA branch, committing qa-automation/, and pushing to GitHub...", async () => {
      const { gitSync } = await qaApi.syncGitHub(activeProjectId);
      setLastGitSync(gitSync);
      await onRefreshBundle();
    });
  };

  const handlePopulateKanban = async () => {
    if (!activeProjectId) return;
    await runAction("Updating task board...", async () => {
      await qaApi.populateKanban(activeProjectId);
      await onRefreshBundle();
    });
  };

  const handleExecuteAndReport = async () => {
    if (!activeProjectId) return;
    await runAction("Running tests and preparing your QA report...", async () => {
      await qaApi.executeAndReport(activeProjectId);
      await onRefreshBundle();
    });
  };

  const handleRunFullPipeline = async () => {
    if (!activeProjectId) return;
    await runAction("Running all QA steps automatically...", async () => {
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

  const handleRetryTicket = async (ticketId: string) => {
    if (!activeProjectId) return;
    await qaApi.retryKanbanTicket(activeProjectId, ticketId);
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
  const activeAgentCount = agents.filter((a) => a.is_active).length;

  return (
    <div className="space-y-5">
      {/* Clean Project Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center space-x-2">
            <FolderCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Project:</span>
          </div>
          {projects.length > 0 ? (
            <select
              value={activeProjectId || ""}
              onChange={(e) => onSelectProject(e.target.value)}
              className="text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              No project yet — start with Step 1 below
            </span>
          )}
        </div>

        <div className="flex items-center space-x-2.5">
          <button
            onClick={onOpenAgentStudio}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Customize AI ({activeAgentCount})</span>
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
              <span>Run All Steps</span>
            </button>
          )}
        </div>
      </div>

      {/* Busy / Error Banners */}
      {busyAction && (
        <div className="px-4 py-3 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 text-xs font-semibold flex items-center space-x-2.5">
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

      {/* Pending Human Approval Banner */}
      {activeProjectId &&
        bundle?.approvals &&
        bundle.approvals.some((a) => a.status === "PENDING") && (
          <div className="bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-2xl p-4 space-y-2.5">
            <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
              Action Needed: Please review and approve to continue
            </div>
            {bundle.approvals
              .filter((a) => a.status === "PENDING")
              .map((item) => (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/70 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-slate-100">{item.title}</div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      {item.summary}
                    </p>
                  </div>
                  <div className="flex items-center space-x-2 shrink-0">
                    <button
                      onClick={() =>
                        runAction("Approved — continuing...", async () => {
                          await qaApi.approveAndResume(activeProjectId, item.id);
                          await onRefreshBundle();
                        })
                      }
                      disabled={Boolean(busyAction)}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                    >
                      Approve &amp; Continue
                    </button>
                    <button
                      onClick={async () => {
                        await qaApi.resolveApproval(activeProjectId, item.id, "REJECTED");
                        await onRefreshBundle();
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-200 dark:bg-slate-800 hover:bg-rose-600 hover:text-white text-slate-700 dark:text-slate-200"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}

      {/* Main 7-Step Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Step List */}
        <div className="lg:col-span-4 space-y-2">
          {WORKFLOW_STEPS.map((item) => {
            const Icon = item.icon;
            const isSelected = activeStep === item.step;
            const isDone = currentProjectStep >= item.step && Boolean(activeProjectId);

            return (
              <button
                key={item.step}
                onClick={() => setActiveStep(item.step)}
                className={`w-full text-left p-3.5 rounded-xl border transition flex items-center space-x-3 ${
                  isSelected
                    ? "bg-white dark:bg-slate-900 border-blue-600 shadow-sm ring-1 ring-blue-600/20"
                    : "bg-white/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:bg-white dark:hover:bg-slate-900"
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
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {item.title}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {item.desc}
                  </p>
                </div>
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isSelected ? "text-blue-600 dark:text-blue-400" : "text-slate-400"
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Right Active Step Card */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs min-h-[480px] dark:[&_h2]:text-slate-100 dark:[&_h4]:text-slate-200 dark:[&_label]:text-slate-300 dark:[&_input]:bg-slate-800 dark:[&_input]:border-slate-700 dark:[&_input]:text-slate-100 dark:[&_textarea]:bg-slate-800 dark:[&_textarea]:border-slate-700 dark:[&_textarea]:text-slate-100 dark:[&_select]:bg-slate-800 dark:[&_select]:border-slate-700 dark:[&_select]:text-slate-100">
          {/* STEP 1 */}
          {activeStep === 1 && (
            <div className="space-y-5">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
                <h2 className="text-lg font-bold text-slate-900">1. Connect your project</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Tell QA-Office where your app lives so we can analyze it and test it.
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
                      placeholder="e.g., My Company Website"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Website URL (where your app runs)
                    </label>
                    <input
                      type="text"
                      value={targetBaseUrl}
                      onChange={(e) => setTargetBaseUrl(e.target.value)}
                      placeholder="http://localhost:3000"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Where is the code?
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "github", label: "GitHub Link" },
                        { id: "local_path", label: "Folder on this PC" },
                        { id: "inline_files", label: "Paste Code" },
                      ] as const
                    ).map((opt) => (
                      <button
                        type="button"
                        key={opt.id}
                        onClick={() => setSourceType(opt.id)}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold border transition ${
                          sourceType === opt.id
                            ? "bg-blue-50 dark:bg-blue-950 border-blue-600 text-blue-700 dark:text-blue-300"
                            : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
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
                        GitHub URL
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
                      Folder Path on this Computer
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
                        File Name
                      </label>
                      <input
                        type="text"
                        value={inlineFilePath}
                        onChange={(e) => setInlineFilePath(e.target.value)}
                        placeholder="src/routes/auth.ts"
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Code Snippet
                      </label>
                      <textarea
                        rows={5}
                        value={inlineFileContent}
                        onChange={(e) => setInlineFileContent(e.target.value)}
                        placeholder="Paste a sample file or route..."
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                )}

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={Boolean(busyAction)}
                    className="inline-flex items-center space-x-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                  >
                    <span>Connect &amp; Next Step</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* STEP 2 */}
          {activeStep === 2 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">2. Scan your app</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    AI reads your project to discover pages, features, and areas that need testing.
                  </p>
                </div>
                <button
                  onClick={handleScanCodebase}
                  disabled={!activeProjectId || Boolean(busyAction)}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                >
                  <ScanSearch className="w-4 h-4" />
                  <span>{bundle?.latestScan ? "Scan Again" : "Scan My App"}</span>
                </button>
              </div>

              {!activeProjectId ? (
                <EmptyProjectNotice onGoToStep1={() => setActiveStep(1)} />
              ) : bundle?.latestScan ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                    <div className="font-bold mb-1">What we found</div>
                    {bundle.latestScan.summary}
                  </div>

                  {/* Plain-English Highlights */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                      <h4 className="font-bold text-slate-800 mb-2">Features Detected</h4>
                      <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-300">
                        {bundle.latestScan.existing_features.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20">
                      <h4 className="font-bold text-rose-900 dark:text-rose-300 mb-2">
                        Areas to Test Carefully
                      </h4>
                      <ul className="list-disc list-inside space-y-1 text-rose-900 dark:text-rose-200">
                        {bundle.latestScan.risk_areas.map((risk, i) => (
                          <li key={i}>{risk}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Collapsible Technical Details */}
                  <button
                    type="button"
                    onClick={() => setShowTechScan((v) => !v)}
                    className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    {showTechScan ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {showTechScan ? "Hide" : "Show"} Technical Details (
                      {bundle.latestScan.frontend_components.length} UI files,{" "}
                      {bundle.latestScan.api_endpoints.length} APIs,{" "}
                      {bundle.latestScan.database_models.length} DB tables)
                    </span>
                  </button>

                  {showTechScan && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-1">
                      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 max-h-40 overflow-y-auto">
                        <div className="font-bold mb-1">UI Components</div>
                        {bundle.latestScan.frontend_components.map((c, i) => (
                          <div key={i} className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                            {c.name} ({c.path})
                          </div>
                        ))}
                      </div>
                      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 max-h-40 overflow-y-auto">
                        <div className="font-bold mb-1">API Endpoints</div>
                        {bundle.latestScan.api_endpoints.map((ep, i) => (
                          <div key={i} className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                            {ep.method} {ep.endpoint}
                          </div>
                        ))}
                      </div>
                      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 max-h-40 overflow-y-auto">
                        <div className="font-bold mb-1">Database Tables</div>
                        {bundle.latestScan.database_models.map((m, i) => (
                          <div key={i} className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                            {m.name}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      onClick={() => setActiveStep(3)}
                      className="inline-flex items-center space-x-1 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 rounded-lg"
                    >
                      <span>Next: Add Requirements</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-16 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                  <ScanSearch className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-xs text-slate-500">
                    Click <strong>Scan My App</strong> so AI can understand your project.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* STEP 3 */}
          {activeStep === 3 && (
            <div className="space-y-5">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
                <h2 className="text-lg font-bold text-slate-900">3. Add requirements</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Upload a project document (SRS, user stories) or type what your app is supposed to do.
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
                          Title
                        </label>
                        <input
                          type="text"
                          value={reqTitle}
                          onChange={(e) => setReqTitle(e.target.value)}
                          placeholder="e.g., Login & Checkout Requirements"
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Type</label>
                        <select
                          value={reqDocType}
                          onChange={(e) => setReqDocType(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="SRS">Requirements (SRS)</option>
                          <option value="User Stories">User Stories</option>
                          <option value="PRD">Product Doc (PRD)</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Upload a File (Optional)
                      </label>
                      <input
                        type="file"
                        accept=".md,.txt,.json,.csv,.html,.xml"
                        onChange={(e) => setReqFile(e.target.files?.[0] || null)}
                        className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 border border-slate-200 dark:border-slate-700 rounded-lg p-1.5"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Or Write / Paste Requirements
                      </label>
                      <textarea
                        rows={5}
                        value={reqText}
                        onChange={(e) => setReqText(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        placeholder="Example:&#10;1. Users can sign in with email and password.&#10;2. Users can view their dashboard after login."
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <button
                        type="submit"
                        disabled={Boolean(busyAction)}
                        className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                      >
                        <FileUp className="w-4 h-4" />
                        <span>Save Requirements</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveStep(4)}
                        className="inline-flex items-center space-x-1 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 rounded-lg"
                      >
                        <span>Next: Create Test Cases</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </form>

                  {bundle?.requirements && bundle.requirements.length > 0 && (
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <h4 className="text-xs font-bold text-slate-800">
                        Saved Requirements ({bundle.requirements.length})
                      </h4>
                      {bundle.requirements.map((doc) => (
                        <div
                          key={doc.id}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {doc.title}
                            </span>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                              {doc.content}
                            </p>
                          </div>
                          <button
                            onClick={async () => {
                              await qaApi.deleteRequirement(activeProjectId, doc.id);
                              await onRefreshBundle();
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* STEP 4 */}
          {activeStep === 4 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">4. Create test cases</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    AI creates step-by-step test cases grouped by feature/module.
                  </p>
                </div>
                <div className="flex items-center space-x-2">
                  <Link
                    href="/test-cases"
                    className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Open Table &amp; CSV
                  </Link>
                  <button
                    onClick={handleGenerateTestCases}
                    disabled={!activeProjectId || Boolean(busyAction)}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                  >
                    <ListChecks className="w-4 h-4" />
                    <span>
                      {bundle?.testCases.length ? "Regenerate" : "Create Test Cases"}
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
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                          <span className="px-2 py-0.5 text-[11px] font-mono font-bold rounded bg-slate-900 dark:bg-slate-700 text-white">
                            {tc.code}
                          </span>
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {tc.title}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                          {tc.module_name || tc.scenario} • {tc.priority}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        <strong>Expected:</strong> {tc.expected_result}
                      </p>
                    </div>
                  ))}
                  <div className="flex justify-end pt-2">
                    <button
                      onClick={() => setActiveStep(5)}
                      className="inline-flex items-center space-x-1 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 rounded-lg"
                    >
                      <span>Next: Build Automated Tests</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-16 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                  <ListChecks className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-xs text-slate-500">
                    Click <strong>Create Test Cases</strong> to generate your QA checklist.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* STEP 5 */}
          {activeStep === 5 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">5. Build automated tests</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    AI turns your test cases into automated browser scripts.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {bundle?.project.source_type === "github" && bundle.scripts.length > 0 && (
                    <button
                      onClick={handleSyncGitHub}
                      disabled={!activeProjectId || Boolean(busyAction)}
                      className="inline-flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg disabled:opacity-50"
                    >
                      <GitBranch className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>Commit &amp; Push Branch</span>
                    </button>
                  )}
                  <button
                    onClick={handleGenerateScripts}
                    disabled={!activeProjectId || Boolean(busyAction)}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                  >
                    <Code2 className="w-4 h-4" />
                    <span>{bundle?.scripts.length ? "Rebuild Tests" : "Build Automated Tests"}</span>
                  </button>
                </div>
              </div>

              {lastGitSync && (
                <div
                  className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                    lastGitSync.pushed
                      ? "bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200"
                      : "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200"
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <GitBranch className="w-4 h-4 shrink-0" />
                    <span>
                      <strong>{lastGitSync.branch || "Git Sync"}:</strong> {lastGitSync.message}
                      {lastGitSync.commitSha ? ` (${lastGitSync.commitSha})` : ""}
                    </span>
                  </div>
                  {lastGitSync.branchUrl && lastGitSync.pushed && (
                    <a
                      href={lastGitSync.branchUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-semibold text-[11px] hover:bg-blue-700"
                    >
                      View Branch on GitHub
                    </a>
                  )}
                </div>
              )}

              {!activeProjectId ? (
                <EmptyProjectNotice onGoToStep1={() => setActiveStep(1)} />
              ) : bundle?.scripts.length ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong>
                        qa-automation/ ({bundle.scripts.length} files ready)
                      </strong>
                      <p className="text-[11px] opacity-85 mt-0.5">
                        Organized into .github/workflows, config, data, fixtures, pages, api, tests (e2e/api/smoke), utils, and reports.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowScriptCode((v) => !v)}
                    className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    {showScriptCode ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>{showScriptCode ? "Hide" : "Explore"} qa-automation/ Project Files</span>
                  </button>

                  {showScriptCode && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                      <div className="md:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3 max-h-[380px] overflow-y-auto space-y-2">
                        <div className="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-300 px-1">
                          qa-automation/
                        </div>
                        {Object.entries(
                          bundle.scripts.reduce<Record<string, typeof bundle.scripts>>(
                            (acc, script) => {
                              const parts = script.file_name.replace(/\\/g, "/").split("/");
                              const group =
                                parts.length > 1
                                  ? parts[0] === "tests" && parts.length > 2
                                    ? `${parts[0]}/${parts[1]}/`
                                    : `${parts[0]}/`
                                  : "(root)";
                              if (!acc[group]) acc[group] = [];
                              acc[group].push(script);
                              return acc;
                            },
                            {}
                          )
                        )
                          .sort(([a], [b]) => a.localeCompare(b))
                          .map(([folder, files]) => (
                            <div key={folder} className="space-y-1">
                              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1.5 pt-1">
                                {folder}
                              </div>
                              {files.map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => setSelectedScriptId(s.id)}
                                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-mono truncate transition ${
                                    activeScript?.id === s.id
                                      ? "bg-slate-900 text-white dark:bg-blue-600"
                                      : "text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                                  }`}
                                >
                                  {s.file_name}
                                </button>
                              ))}
                            </div>
                          ))}
                      </div>

                      {activeScript && (
                        <div className="md:col-span-7 rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
                          <div className="px-4 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-xs text-slate-300">
                            <span className="font-mono truncate">
                              qa-automation/{activeScript.file_name}
                            </span>
                            <button
                              onClick={() => handleCopyCode(activeScript.id, activeScript.code)}
                              className="inline-flex items-center space-x-1 px-2 py-1 rounded bg-slate-800 text-slate-200 text-[11px] shrink-0"
                            >
                              {copiedId === activeScript.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedId === activeScript.id ? "Copied" : "Copy"}</span>
                            </button>
                          </div>
                          <pre className="p-4 text-[11px] font-mono text-slate-100 overflow-x-auto max-h-[340px]">
                            {activeScript.code}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      onClick={() => setActiveStep(6)}
                      className="inline-flex items-center space-x-1 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 rounded-lg"
                    >
                      <span>Next: View Task Board</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-16 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                  <Code2 className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-xs text-slate-500">
                    Click <strong>Build Automated Tests</strong> to create browser test scripts.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* STEP 6 */}
          {activeStep === 6 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">6. View task board</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    See all tasks organized across stages. Click any card for details.
                  </p>
                </div>
                <div className="flex items-center space-x-2">
                  <button
                    onClick={handlePopulateKanban}
                    disabled={!activeProjectId || Boolean(busyAction)}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                  >
                    <Kanban className="w-4 h-4" />
                    <span>Refresh Board</span>
                  </button>
                  <button
                    onClick={() => setActiveStep(7)}
                    className="inline-flex items-center space-x-1 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-emerald-600 rounded-lg"
                  >
                    <span>Next: Run Tests</span>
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
                  onRetryTicket={handleRetryTicket}
                  onSyncBoard={handlePopulateKanban}
                  syncing={Boolean(busyAction)}
                />
              )}
            </div>
          )}

          {/* STEP 7 */}
          {activeStep === 7 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">7. Run &amp; get QA report</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Runs your automated tests and gives you a clear summary of what passed or failed.
                  </p>
                </div>
                <button
                  onClick={handleExecuteAndReport}
                  disabled={!activeProjectId || Boolean(busyAction)}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Run Tests Now</span>
                </button>
              </div>

              {!activeProjectId ? (
                <EmptyProjectNotice onGoToStep1={() => setActiveStep(1)} />
              ) : bundle?.latestRun && bundle?.latestReport ? (
                (() => {
                  const allRuns = bundle.testRuns?.length ? bundle.testRuns : [bundle.latestRun];
                  const activeRun =
                    allRuns.find((r) => r.id === selectedRunId) || bundle.latestRun;
                  const activePassRate =
                    activeRun.total_tests > 0
                      ? Math.round((activeRun.passed_count / activeRun.total_tests) * 100)
                      : 0;

                  const readinessLabel =
                    bundle.latestReport.release_readiness === "READY"
                      ? "Ready to Release"
                      : bundle.latestReport.release_readiness === "CONDITIONAL"
                      ? "Needs Review"
                      : "Not Ready (Failures Found)";

                  return (
                    <div className="space-y-5">
                      {allRuns.length > 1 && (
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-slate-700 dark:text-slate-300">
                            Past Runs ({allRuns.length}):
                          </span>
                          <select
                            value={activeRun.id}
                            onChange={(e) => setSelectedRunId(e.target.value)}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                          >
                            {allRuns.map((run, idx) => (
                              <option key={run.id} value={run.id}>
                                Run #{allRuns.length - idx} — {run.passed_count}/{run.total_tests}{" "}
                                passed ({new Date(run.created_at).toLocaleString()})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {/* Simple 3-card Summary */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                          <div className="text-[11px] text-slate-500 font-semibold">Status</div>
                          <div
                            className={`text-sm font-extrabold mt-0.5 ${
                              bundle.latestReport.release_readiness === "READY"
                                ? "text-emerald-600"
                                : bundle.latestReport.release_readiness === "CONDITIONAL"
                                ? "text-amber-600"
                                : "text-rose-600"
                            }`}
                          >
                            {readinessLabel}
                          </div>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                          <div className="text-[11px] text-slate-500 font-semibold">Tests Passed</div>
                          <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100 mt-0.5">
                            {activeRun.passed_count} of {activeRun.total_tests} ({activePassRate}%)
                          </div>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                          <div className="text-[11px] text-slate-500 font-semibold">Tests Failed</div>
                          <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100 mt-0.5">
                            {activeRun.failed_count}
                          </div>
                        </div>
                      </div>

                      <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-slate-800 dark:text-emerald-100 leading-relaxed">
                        <div className="font-bold mb-1">Summary</div>
                        {bundle.latestReport.executive_summary}
                      </div>

                      {/* Simple Pass/Fail List */}
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                        {activeRun.results.map((r, i) => (
                          <div
                            key={i}
                            className="px-3.5 py-2.5 bg-white dark:bg-slate-900 flex items-center justify-between text-xs"
                          >
                            <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {r.testTitle}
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
                        ))}
                      </div>

                      {/* Staged GitHub Issues */}
                      {bundle.latestReport.staged_github_issues.length > 0 && (
                        <div className="space-y-2.5">
                          <h4 className="text-xs font-bold text-slate-800">
                            Found Issues (Approve to Post on GitHub)
                          </h4>
                          {bundle.latestReport.staged_github_issues.map((issue) => (
                            <div
                              key={issue.id}
                              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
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
                                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold border ${
                                    issue.approved
                                      ? "bg-emerald-600 text-white border-emerald-600"
                                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700"
                                  }`}
                                >
                                  {issue.approved ? "Approved" : "Approve"}
                                </button>
                                {issue.publishedUrl ? (
                                  <a
                                    href={issue.publishedUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-blue-600 text-white"
                                  >
                                    View on GitHub ↗
                                  </a>
                                ) : (
                                  issue.approved && (
                                    <button
                                      onClick={() =>
                                        runAction("Posting issue to GitHub...", async () => {
                                          await qaApi.publishGitHubIssue(
                                            activeProjectId,
                                            bundle.latestReport!.id,
                                            issue.id
                                          );
                                          await onRefreshBundle();
                                        })
                                      }
                                      className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white"
                                    >
                                      Post to GitHub
                                    </button>
                                  )
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Optional Technical Logs & Screenshots */}
                      {(activeRun.execution_log || (activeRun.artifacts?.length ?? 0) > 0) && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setShowTechLogs((v) => !v)}
                            className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400"
                          >
                            {showTechLogs ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                            <span>{showTechLogs ? "Hide" : "Show"} Technical Logs &amp; Screenshots</span>
                          </button>

                          {showTechLogs && (
                            <div className="mt-2.5 space-y-2.5">
                              {activeRun.execution_log && (
                                <pre className="p-3 bg-slate-950 text-slate-200 rounded-xl text-[11px] font-mono overflow-x-auto max-h-44 whitespace-pre-wrap">
                                  {activeRun.execution_log}
                                </pre>
                              )}
                              {activeRun.artifacts && activeRun.artifacts.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {activeRun.artifacts.map((art, i) => (
                                    <a
                                      key={i}
                                      href={qaApi.artifactUrl(activeProjectId, art.relativePath)}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-blue-600 hover:underline"
                                    >
                                      {art.name}
                                    </a>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="py-16 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                  <ClipboardCheck className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-xs text-slate-500">
                    Click <strong>Run Tests Now</strong> to execute your tests and see the results.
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
    <div className="py-16 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
      <p className="text-xs text-slate-600 dark:text-slate-400 font-medium">
        Connect a project first in Step 1.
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
