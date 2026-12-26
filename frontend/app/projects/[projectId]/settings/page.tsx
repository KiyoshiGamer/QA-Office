"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Settings,
  GitBranch,
  FileText,
  ScanSearch,
  Bot,
  Terminal,
  Plug,
  Bell,
  Save,
  Trash2,
  CheckCircle2,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { qaApi, type ProjectSourceType } from "../../../../lib/api";
import { useProjectWorkspace } from "../../../../components/ProjectWorkspaceContext";
import McpConnectionsPanel from "../../../../components/McpConnectionsPanel";
import PlaywrightIntegrationPanel from "../../../../components/PlaywrightIntegrationPanel";

type SettingsSection =
  | "general"
  | "repository"
  | "requirements"
  | "scanning"
  | "ai"
  | "environment"
  | "integrations"
  | "notifications";

const SECTIONS: { id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "general", label: "General", icon: Settings },
  { id: "repository", label: "Repository", icon: GitBranch },
  { id: "requirements", label: "Requirements", icon: FileText },
  { id: "scanning", label: "Scanning", icon: ScanSearch },
  { id: "ai", label: "AI Configuration", icon: Bot },
  { id: "environment", label: "Test Environment", icon: Terminal },
  { id: "integrations", label: "Integrations", icon: Plug },
  { id: "notifications", label: "Notifications", icon: Bell },
];

export default function ProjectSettingsPage() {
  const router = useRouter();
  const { projectId, projects, bundle, agents, refreshBundle, refreshProjects, runAction, busyAction } =
    useProjectWorkspace();

  const [activeSection, setActiveSection] = useState<SettingsSection>("general");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Form states synced from bundle.project
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sourceType, setSourceType] = useState<ProjectSourceType>("github");
  const [repoUrl, setRepoUrl] = useState("");
  const [branch, setBranch] = useState("main");
  const [localPath, setLocalPath] = useState("");
  const [targetBaseUrl, setTargetBaseUrl] = useState("http://localhost:3000");
  const [codeOutputTarget, setCodeOutputTarget] = useState<"github" | "local_path">("github");

  // Requirements settings
  const [defaultReqFormat, setDefaultReqFormat] = useState("SRS");
  const [requireTraceability, setRequireTraceability] = useState(true);

  // Scanning settings
  const [autoScanOnSync, setAutoScanOnSync] = useState(false);
  const [scanExcludePaths, setScanExcludePaths] = useState("node_modules, .next, dist, build");
  const [maxFilesToScan, setMaxFilesToScan] = useState(250);

  // Test Environment settings
  const [defaultBrowser, setDefaultBrowser] = useState<"chromium" | "firefox" | "webkit">("chromium");
  const [headlessBrowser, setHeadlessBrowser] = useState(true);
  const [defaultRetries, setDefaultRetries] = useState(2);
  const [browserTimeoutMs, setBrowserTimeoutMs] = useState(30000);

  // Notification settings
  const [notifyOnFailure, setNotifyOnFailure] = useState(true);
  const [notifyOnApproval, setNotifyOnApproval] = useState(true);
  const [notifyWebhookUrl, setNotifyWebhookUrl] = useState("");

  useEffect(() => {
    if (!bundle?.project) return;
    const p = bundle.project;
    const s = p.settings || {};
    setName(p.name);
    setDescription(s.description || "");
    setSourceType(p.source_type);
    setRepoUrl(p.repo_url || "");
    setBranch(p.branch || "main");
    setLocalPath(p.local_path || "");
    setTargetBaseUrl(p.target_base_url || "http://localhost:3000");
    setCodeOutputTarget(
      s.codeOutputTarget || (p.source_type === "local_path" ? "local_path" : "github")
    );

    setDefaultReqFormat(s.defaultRequirementFormat || "SRS");
    setRequireTraceability(s.requireTraceability ?? true);

    setAutoScanOnSync(Boolean(s.autoScanOnSync));
    setScanExcludePaths(
      Array.isArray(s.scanExcludePaths) && s.scanExcludePaths.length > 0
        ? s.scanExcludePaths.join(", ")
        : "node_modules, .next, dist, build"
    );
    setMaxFilesToScan(s.maxFilesToScan ?? 250);

    setDefaultBrowser(s.defaultBrowser || "chromium");
    setHeadlessBrowser(s.headlessBrowser ?? true);
    setDefaultRetries(s.defaultRetries ?? 2);
    setBrowserTimeoutMs(s.browserTimeoutMs ?? 30000);

    setNotifyOnFailure(s.notifyOnFailure ?? true);
    setNotifyOnApproval(s.notifyOnApproval ?? true);
    setNotifyWebhookUrl(s.notifyWebhookUrl || "");
  }, [bundle?.project]);

  if (!bundle) return null;

  const showSaved = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      await qaApi.updateProject(projectId, {
        name: name.trim(),
        source_type: sourceType,
        repo_url: sourceType === "github" || codeOutputTarget === "github" ? repoUrl.trim() || null : null,
        branch: branch.trim() || "main",
        local_path: sourceType === "local_path" || codeOutputTarget === "local_path" ? localPath.trim() || null : null,
        target_base_url: targetBaseUrl.trim() || "http://localhost:3000",
        settings: {
          description: description.trim(),
          codeOutputTarget,
          defaultRequirementFormat: defaultReqFormat,
          requireTraceability,
          autoScanOnSync,
          scanExcludePaths: scanExcludePaths
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          maxFilesToScan,
          defaultBrowser,
          headlessBrowser,
          defaultRetries,
          browserTimeoutMs,
          notifyOnFailure,
          notifyOnApproval,
          notifyWebhookUrl: notifyWebhookUrl.trim(),
        },
      });
      await Promise.all([refreshBundle(), refreshProjects()]);
      showSaved("Project settings saved.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProject = async () => {
    const confirmed = window.confirm(
      `Delete project "${bundle.project.name}"? This permanently removes its scans, test cases, scripts, Kanban tasks, and runs.`
    );
    if (!confirmed) return;
    await runAction("Deleting project...", async () => {
      await qaApi.deleteProject(projectId);
      await refreshProjects();
      router.push("/");
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Settings
        </h1>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
          Configure repository connections, scanning rules, test environments, AI defaults, and integrations.
        </p>
      </div>

      {savedNotice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Settings Sub-Navigation (GitHub Repository Settings style) */}
        <nav className="lg:col-span-3 space-y-1">
          {SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition ${
                  active
                    ? "bg-zinc-200/70 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                    : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900/50 hover:text-zinc-900 dark:hover:text-zinc-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Section Panel */}
        <div className="lg:col-span-9 space-y-5">
          {/* GENERAL */}
          {activeSection === "general" && (
            <>
              <form
                onSubmit={handleSaveSettings}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4"
              >
                <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3">
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    General
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Basic project identity and metadata.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Project Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    className="w-full max-w-md px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Short description of what this project tests..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>Save Changes</span>
                  </button>
                </div>
              </form>

              <div className="rounded-xl border border-rose-500/30 bg-white dark:bg-[#0a0a0a] p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                    Danger Zone
                  </h3>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Permanently delete this project and all associated test cases, scans, scripts, and runs.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={handleDeleteProject}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Project</span>
                </button>
              </div>
            </>
          )}

          {/* REPOSITORY */}
          {activeSection === "repository" && (
            <form
              onSubmit={handleSaveSettings}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4"
            >
              <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Repository
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Configure how QA-Office connects to your source code.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Source Type
                </label>
                <select
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as ProjectSourceType)}
                  className="w-full max-w-xs px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                >
                  <option value="github">GitHub Repository</option>
                  <option value="local_path">Local Project Folder</option>
                  <option value="inline_files">Inline Code</option>
                </select>
              </div>

              {sourceType === "github" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                      GitHub Repository URL
                    </label>
                    <input
                      type="url"
                      value={repoUrl}
                      onChange={(e) => setRepoUrl(e.target.value)}
                      placeholder="https://github.com/org/repo"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                      Default Branch
                    </label>
                    <input
                      type="text"
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
              )}

              {sourceType === "local_path" && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Local Folder Path
                  </label>
                  <input
                    type="text"
                    value={localPath}
                    onChange={(e) => setLocalPath(e.target.value)}
                    placeholder="C:\Website Projects\my-app"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              )}

              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Code Output Target
                  </label>
                  <p className="text-[11px] text-zinc-500 mb-2">
                    Choose whether QA-Office writes generated automation code directly to GitHub or into a local project folder.
                  </p>
                  <select
                    value={codeOutputTarget}
                    onChange={(e) =>
                      setCodeOutputTarget(e.target.value as "github" | "local_path")
                    }
                    className="w-full max-w-xs px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="github">Code directly on GitHub (Branch &amp; Push)</option>
                    <option value="local_path">Code in Local Project Folder</option>
                  </select>
                </div>

                {codeOutputTarget === "local_path" && sourceType !== "local_path" && (
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                      Target Local Project Folder
                    </label>
                    <input
                      type="text"
                      value={localPath}
                      onChange={(e) => setLocalPath(e.target.value)}
                      placeholder="C:\Website Projects\my-app"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                )}

                {codeOutputTarget === "github" && sourceType !== "github" && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Target GitHub Repository URL
                      </label>
                      <input
                        type="url"
                        value={repoUrl}
                        onChange={(e) => setRepoUrl(e.target.value)}
                        placeholder="https://github.com/org/repo"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Base Branch
                      </label>
                      <input
                        type="text"
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Repository</span>
                </button>
              </div>
            </form>
          )}

          {/* REQUIREMENTS */}
          {activeSection === "requirements" && (
            <form
              onSubmit={handleSaveSettings}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4"
            >
              <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Requirements
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Configure default specification formats and traceability checks.
                  </p>
                </div>
                <Link
                  href={`/projects/${projectId}/requirements`}
                  className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                >
                  <span>Manage Docs</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Default Document Type
                </label>
                <select
                  value={defaultReqFormat}
                  onChange={(e) => setDefaultReqFormat(e.target.value)}
                  className="w-full max-w-xs px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                >
                  <option value="SRS">SRS (Software Requirements Spec)</option>
                  <option value="BRD">BRD (Business Requirements Doc)</option>
                  <option value="PRD">PRD (Product Requirements Doc)</option>
                  <option value="User Stories">User Stories</option>
                </select>
              </div>

              <label className="flex items-center justify-between p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 cursor-pointer text-xs">
                <div>
                  <div className="font-medium text-zinc-900 dark:text-zinc-100">
                    Enforce Requirement-to-Test-Case Traceability
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Highlight unmapped requirements when generating QA reports.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={requireTraceability}
                  onChange={(e) => setRequireTraceability(e.target.checked)}
                  className="w-4 h-4 accent-zinc-900 dark:accent-zinc-100"
                />
              </label>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Preferences</span>
                </button>
              </div>
            </form>
          )}

          {/* SCANNING */}
          {activeSection === "scanning" && (
            <form
              onSubmit={handleSaveSettings}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4"
            >
              <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Scanning
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Control codebase scanner scope and exclusion patterns.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Excluded Directories / Globs (comma-separated)
                </label>
                <input
                  type="text"
                  value={scanExcludePaths}
                  onChange={(e) => setScanExcludePaths(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Maximum Files per Scan
                </label>
                <input
                  type="number"
                  min={20}
                  max={2000}
                  value={maxFilesToScan}
                  onChange={(e) => setMaxFilesToScan(Number(e.target.value))}
                  className="w-full max-w-xs px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <label className="flex items-center justify-between p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 cursor-pointer text-xs">
                <div>
                  <div className="font-medium text-zinc-900 dark:text-zinc-100">
                    Auto-scan repository before test generation
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Refresh architecture map automatically when generating new test suites.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoScanOnSync}
                  onChange={(e) => setAutoScanOnSync(e.target.checked)}
                  className="w-4 h-4 accent-zinc-900 dark:accent-zinc-100"
                />
              </label>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Scan Rules</span>
                </button>
              </div>
            </form>
          )}

          {/* AI CONFIGURATION */}
          {activeSection === "ai" && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4">
              <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    AI Configuration
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Active agent models and thinking effort assigned to this workspace.
                  </p>
                </div>
                <Link
                  href={`/projects/${projectId}/agents`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black"
                >
                  <span>Open Agents Studio</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="divide-y divide-zinc-200 dark:divide-zinc-800/80 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
                {agents.map((a) => (
                  <div
                    key={a.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-medium text-zinc-900 dark:text-zinc-100">{a.name}</span>
                      <span className="ml-2 text-[11px] text-zinc-500">{a.role}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300">
                        {a.model}
                      </span>
                      <span className="text-zinc-500">{a.thinking_effort}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TEST ENVIRONMENT */}
          {activeSection === "environment" && (
            <form
              onSubmit={handleSaveSettings}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4"
            >
              <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Test Environment
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Playwright execution target URL, browser engine, retries, and timeout settings.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Target Application Base URL
                </label>
                <input
                  type="text"
                  value={targetBaseUrl}
                  onChange={(e) => setTargetBaseUrl(e.target.value)}
                  placeholder="http://localhost:3000"
                  className="w-full max-w-md px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Browser Engine
                  </label>
                  <select
                    value={defaultBrowser}
                    onChange={(e) =>
                      setDefaultBrowser(e.target.value as "chromium" | "firefox" | "webkit")
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="chromium">Chromium</option>
                    <option value="firefox">Firefox</option>
                    <option value="webkit">WebKit</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Max Retries
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={defaultRetries}
                    onChange={(e) => setDefaultRetries(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Timeout (ms)
                  </label>
                  <input
                    type="number"
                    min={5000}
                    max={120000}
                    value={browserTimeoutMs}
                    onChange={(e) => setBrowserTimeoutMs(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 cursor-pointer text-xs">
                <div>
                  <div className="font-medium text-zinc-900 dark:text-zinc-100">
                    Run Playwright in Headless Mode
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Disable to watch browser tests execute visibly on your machine.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={headlessBrowser}
                  onChange={(e) => setHeadlessBrowser(e.target.checked)}
                  className="w-4 h-4 accent-zinc-900 dark:accent-zinc-100"
                />
              </label>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Environment</span>
                </button>
              </div>
            </form>
          )}

          {/* INTEGRATIONS */}
          {activeSection === "integrations" && (
            <div className="space-y-5">
              <PlaywrightIntegrationPanel projectId={projectId} />
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-2">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  MCP Connections
                </h2>
                <p className="text-xs text-zinc-500">
                  Connect Antigravity, Claude Code, Cursor, or Codex CLI via MCP to generate and sync test suites directly into this project.
                </p>
              </div>
              <McpConnectionsPanel projects={projects} />
            </div>
          )}

          {/* NOTIFICATIONS */}
          {activeSection === "notifications" && (
            <form
              onSubmit={handleSaveSettings}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4"
            >
              <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Notifications
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Configure alerts for test failures and human-in-the-loop approval gates.
                </p>
              </div>

              <label className="flex items-center justify-between p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 cursor-pointer text-xs">
                <div>
                  <div className="font-medium text-zinc-900 dark:text-zinc-100">
                    Notify on Test Run Failures
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Trigger alerts when a Playwright execution finishes with failed tests.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={notifyOnFailure}
                  onChange={(e) => setNotifyOnFailure(e.target.checked)}
                  className="w-4 h-4 accent-zinc-900 dark:accent-zinc-100"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 cursor-pointer text-xs">
                <div>
                  <div className="font-medium text-zinc-900 dark:text-zinc-100">
                    Notify on Approval Requests
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Alert when an AI agent pauses for human review or sign-off.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={notifyOnApproval}
                  onChange={(e) => setNotifyOnApproval(e.target.checked)}
                  className="w-4 h-4 accent-zinc-900 dark:accent-zinc-100"
                />
              </label>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Webhook URL (Slack / Discord / Teams — Optional)
                </label>
                <input
                  type="url"
                  value={notifyWebhookUrl}
                  onChange={(e) => setNotifyWebhookUrl(e.target.value)}
                  placeholder="https://hooks.slack.com/services/..."
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Notifications</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
