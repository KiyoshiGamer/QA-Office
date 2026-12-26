"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronsUpDown,
  FolderGit2,
  FolderOpen,
  Code2,
  LayoutGrid,
  Plus,
  Search,
  Settings,
  User,
  Terminal,
  Circle,
  Pause,
  Play,
  Loader2,
} from "lucide-react";
import { qaApi, type HealthResponse, type ProjectRecord } from "../lib/api";
import ThemeToggle from "./ThemeToggle";
import CreateProjectModal from "./CreateProjectModal";

interface AppHeaderProps {
  projects: ProjectRecord[];
  activeProject?: ProjectRecord | null;
  health?: HealthResponse | null;
  agentsPaused?: boolean;
  togglingPause?: boolean;
  onTogglePauseAgents?: () => void | Promise<void>;
  onProjectsChanged?: (created?: ProjectRecord) => void | Promise<void>;
}

export default function AppHeader({
  projects,
  activeProject,
  health,
  agentsPaused: controlledPaused,
  togglingPause: controlledToggling,
  onTogglePauseAgents,
  onProjectsChanged,
}: AppHeaderProps) {
  const router = useRouter();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [localPaused, setLocalPaused] = useState(Boolean(health?.globalAiPaused));
  const [localToggling, setLocalToggling] = useState(false);

  useEffect(() => {
    if (typeof health?.globalAiPaused === "boolean") {
      setLocalPaused(health.globalAiPaused);
    }
  }, [health?.globalAiPaused]);

  const isPaused = controlledPaused !== undefined ? controlledPaused : localPaused;
  const isToggling = controlledToggling !== undefined ? controlledToggling : localToggling;

  const handlePauseToggle = async () => {
    if (onTogglePauseAgents) {
      await onTogglePauseAgents();
      return;
    }
    setLocalToggling(true);
    try {
      const res = await qaApi.setKillSwitch({ global_ai_paused: !localPaused });
      setLocalPaused(Boolean(res.settings.global_ai_paused));
    } finally {
      setLocalToggling(false);
    }
  };

  const switcherRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredProjects = projects.filter((p) =>
    p.name.toLowerCase().includes(query.toLowerCase())
  );

  const renderSourceIcon = (sourceType: ProjectRecord["source_type"]) => {
    if (sourceType === "github") return <FolderGit2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
    if (sourceType === "local_path") return <FolderOpen className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
    return <Code2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
  };

  return (
    <>
      <header className="sticky top-0 z-40 h-14 border-b border-zinc-200 dark:border-zinc-800/90 bg-white/90 dark:bg-[#0a0a0a]/90 backdrop-blur-md">
        <div className="max-w-[1400px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          {/* Left: Logo + Breadcrumb + Project Switcher */}
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/"
              className="flex items-center gap-2 text-zinc-900 dark:text-zinc-100 hover:opacity-90 transition shrink-0"
            >
              <div className="w-7 h-7 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black flex items-center justify-center font-bold text-sm tracking-tight">
                Q
              </div>
              <span className="font-semibold text-sm tracking-tight hidden sm:inline">
                QA-Office
              </span>
            </Link>

            <span className="text-zinc-300 dark:text-zinc-700 text-base font-light select-none">/</span>

            {/* Project Switcher Dropdown */}
            <div className="relative min-w-0" ref={switcherRef}>
              <button
                type="button"
                onClick={() => setSwitcherOpen((v) => !v)}
                className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-900 flex items-center gap-2 text-xs font-medium text-zinc-900 dark:text-zinc-100 max-w-[220px] sm:max-w-[280px] transition"
              >
                {activeProject ? (
                  <>
                    {renderSourceIcon(activeProject.source_type)}
                    <span className="truncate">{activeProject.name}</span>
                  </>
                ) : (
                  <>
                    <LayoutGrid className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span className="truncate text-zinc-500 dark:text-zinc-400">
                      Select project
                    </span>
                  </>
                )}
                <ChevronsUpDown className="w-3.5 h-3.5 text-zinc-400 shrink-0 ml-auto" />
              </button>

              {switcherOpen && (
                <div className="absolute left-0 mt-1.5 w-72 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0c0c0e] shadow-xl overflow-hidden z-50">
                  <div className="p-2 border-b border-zinc-200 dark:border-zinc-800">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Find a project..."
                        autoFocus
                        className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
                      />
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                    {filteredProjects.length === 0 ? (
                      <div className="px-2.5 py-4 text-center text-xs text-zinc-500">
                        No projects found
                      </div>
                    ) : (
                      filteredProjects.map((proj) => {
                        const isCurrent = activeProject?.id === proj.id;
                        return (
                          <button
                            key={proj.id}
                            type="button"
                            onClick={() => {
                              setSwitcherOpen(false);
                              setQuery("");
                              router.push(`/projects/${proj.id}`);
                            }}
                            className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition ${
                              isCurrent
                                ? "bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-medium"
                                : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900/70"
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {renderSourceIcon(proj.source_type)}
                              <div className="min-w-0">
                                <div className="truncate">{proj.name}</div>
                                <div className="text-[10px] text-zinc-500 font-mono truncate">
                                  {proj.source_type === "github"
                                    ? proj.branch || "main"
                                    : proj.source_type}
                                </div>
                              </div>
                            </div>
                            {isCurrent && <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="p-1.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSwitcherOpen(false);
                        setCreateOpen(true);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/80 flex items-center gap-2 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Project</span>
                    </button>
                    <Link
                      href="/"
                      onClick={() => setSwitcherOpen(false)}
                      className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/80 flex items-center gap-2 transition"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>View All Projects</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Pause/Resume Agents, Status, Workspace Settings, Theme, Profile */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePauseToggle}
              disabled={isToggling}
              title={
                isPaused
                  ? "Resume all AI agents and orchestration"
                  : "Pause all AI agents (stops pipeline & MCP agent execution)"
              }
              className={`h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border text-xs font-medium transition disabled:opacity-50 ${
                isPaused
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25"
                  : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900"
              }`}
            >
              {isToggling ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isPaused ? (
                <Play className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Pause className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {isPaused ? "Resume Agents" : "Pause Agents"}
              </span>
            </button>

            <div
              title={
                health?.databaseConnected
                  ? `Connected to PostgreSQL • ${health.activeAgentsCount} agents`
                  : "Backend offline or connecting"
              }
              className="hidden md:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
            >
              <Circle
                className={`w-2 h-2 fill-current ${
                  health?.databaseConnected ? "text-emerald-500" : "text-amber-500"
                }`}
              />
              <span>{health?.databaseConnected ? "PERN Online" : "Offline"}</span>
            </div>

            <Link
              href="/settings"
              title="Workspace Settings & MCP"
              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Workspace</span>
            </Link>

            <ThemeToggle />

            {/* User Profile Menu */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                aria-label="User profile"
                className="h-8 w-8 rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-500 flex items-center justify-center text-xs font-semibold transition"
              >
                <User className="w-3.5 h-3.5" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-1.5 w-56 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0c0c0e] shadow-xl overflow-hidden z-50">
                  <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-zinc-800">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      QA Engineer
                    </div>
                    <div className="text-[11px] text-zinc-500 font-mono">
                      Local PERN Workspace
                    </div>
                  </div>
                  <div className="p-1.5 space-y-0.5 text-xs">
                    <Link
                      href="/"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                    >
                      <LayoutGrid className="w-3.5 h-3.5 text-zinc-400" />
                      <span>All Projects</span>
                    </Link>
                    <Link
                      href="/settings"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                    >
                      <Terminal className="w-3.5 h-3.5 text-zinc-400" />
                      <span>MCP &amp; Workspace Settings</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <CreateProjectModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={async (project) => {
          if (onProjectsChanged) {
            await onProjectsChanged(project);
          }
          router.push(`/projects/${project.id}`);
        }}
      />
    </>
  );
}
