"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FolderGit2,
  FolderOpen,
  Code2,
  Plus,
  Search,
  GitBranch,
  ArrowRight,
  Clock,
  Globe,
  Settings,
  Sparkles,
  Loader2,
} from "lucide-react";
import { qaApi, type HealthResponse, type ProjectRecord } from "../lib/api";
import AppHeader from "../components/AppHeader";
import CreateProjectModal from "../components/CreateProjectModal";

const STEP_LABELS: Record<number, string> = {
  1: "Connected",
  2: "Codebase Scanned",
  3: "Requirements Added",
  4: "Test Cases Ready",
  5: "Automation Built",
  6: "Kanban Synced",
  7: "Executed & Reported",
};

export default function ProjectsDirectoryPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | "github" | "local_path" | "inline_files">("all");
  const [createOpen, setCreateOpen] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [projRes, healthRes] = await Promise.all([
        qaApi.listProjects().catch(() => ({ projects: [] })),
        qaApi.health().catch(() => null),
      ]);
      setProjects(projRes.projects);
      setHealth(healthRes);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = projects.filter((p) => {
    if (sourceFilter !== "all" && p.source_type !== sourceFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        (p.repo_url || "").toLowerCase().includes(q) ||
        (p.local_path || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const renderSourceBadge = (proj: ProjectRecord) => {
    if (proj.source_type === "github") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300">
          <FolderGit2 className="w-3 h-3 text-zinc-400" />
          GitHub
        </span>
      );
    }
    if (proj.source_type === "local_path") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300">
          <FolderOpen className="w-3 h-3 text-zinc-400" />
          Local Folder
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300">
        <Code2 className="w-3 h-3 text-zinc-400" />
        Inline
      </span>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-[#000000]">
      <AppHeader
        projects={projects}
        health={health}
        onProjectsChanged={async () => {
          await loadData();
        }}
      />

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Page Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800/80 pb-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Projects
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              Select a repository workspace to manage test cases, AI agents, Kanban tasks, and Playwright runs.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Workspace Settings</span>
            </Link>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Project</span>
            </button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects by name, repo URL, or path..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
            />
          </div>

          <div className="flex items-center gap-1 bg-zinc-100 dark:bg-[#0a0a0a] p-1 rounded-lg border border-zinc-200 dark:border-zinc-800">
            {(
              [
                { id: "all", label: "All" },
                { id: "github", label: "GitHub" },
                { id: "local_path", label: "Local" },
                { id: "inline_files", label: "Inline" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSourceFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                  sourceFilter === tab.id
                    ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-2xs"
                    : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Projects List / Grid */}
        {loading ? (
          <div className="py-20 flex items-center justify-center text-zinc-500 text-xs gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading projects...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-12 text-center space-y-4">
            <div className="w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center mx-auto">
              <Sparkles className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {projects.length === 0 ? "No projects connected yet" : "No matching projects"}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-md mx-auto">
                {projects.length === 0
                  ? "Connect a GitHub repository or local project folder to scan your codebase, manage test cases, and run Playwright automation."
                  : "Try a different search query or filter."}
              </p>
            </div>
            {projects.length === 0 && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create First Project</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((proj) => {
              const stepNum = Math.min(Math.max(proj.current_step || 1, 1), 7);
              const progressPct = Math.round((stepNum / 7) * 100);
              return (
                <Link
                  key={proj.id}
                  href={`/projects/${proj.id}`}
                  className="group rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] hover:border-zinc-400 dark:hover:border-zinc-600 p-5 flex flex-col justify-between gap-4 transition"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate transition">
                          {proj.name}
                        </h2>
                        <p className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
                          {proj.repo_url || proj.local_path || "Inline source files"}
                        </p>
                      </div>
                      {renderSourceBadge(proj)}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {proj.source_type === "github" && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <GitBranch className="w-3 h-3" />
                          {proj.branch || "main"}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                        <Globe className="w-3 h-3 shrink-0" />
                        <span className="truncate">{proj.target_base_url}</span>
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-600 dark:text-zinc-400 font-medium">
                        {STEP_LABELS[stepNum] || proj.status}
                      </span>
                      <span className="font-mono text-zinc-500">Step {stepNum}/7</span>
                    </div>
                    <div className="h-1 w-full rounded-full bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-zinc-900 dark:bg-zinc-200 transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Updated {new Date(proj.updated_at).toLocaleDateString()}
                      </span>
                      <span className="inline-flex items-center gap-1 text-zinc-700 dark:text-zinc-300 font-medium group-hover:translate-x-0.5 transition-transform">
                        Open <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      <CreateProjectModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={async (project) => {
          await loadData();
          router.push(`/projects/${project.id}`);
        }}
      />
    </div>
  );
}
