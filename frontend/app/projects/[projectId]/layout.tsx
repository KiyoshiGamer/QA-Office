"use client";

import React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertTriangle, Loader2, PauseCircle, Play, X } from "lucide-react";
import {
  ProjectWorkspaceProvider,
  useProjectWorkspace,
} from "../../../components/ProjectWorkspaceContext";
import AppHeader from "../../../components/AppHeader";
import ProjectNav from "../../../components/ProjectNav";

function ProjectShell({ children }: { children: React.ReactNode }) {
  const {
    projectId,
    projects,
    bundle,
    agents,
    health,
    loading,
    notFound,
    busyAction,
    errorMsg,
    agentsPaused,
    togglingPause,
    clearError,
    togglePauseAgents,
    refreshProjects,
  } = useProjectWorkspace();

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-[#000000]">
      <AppHeader
        projects={projects}
        activeProject={bundle?.project || projects.find((p) => p.id === projectId) || null}
        health={health}
        agentsPaused={agentsPaused}
        togglingPause={togglingPause}
        onTogglePauseAgents={togglePauseAgents}
        onProjectsChanged={refreshProjects}
      />

      <ProjectNav projectId={projectId} bundle={bundle} agents={agents} />

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {agentsPaused && (
          <div className="px-4 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-medium flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <PauseCircle className="w-4 h-4 shrink-0" />
              <span>
                All AI agents are paused. Automated pipeline runs and MCP agent claims are on hold until resumed.
              </span>
            </div>
            <button
              type="button"
              onClick={togglePauseAgents}
              disabled={togglingPause}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 transition"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Resume Agents</span>
            </button>
          </div>
        )}
        {busyAction && (
          <div className="px-4 py-2.5 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-700 dark:text-blue-300 text-xs font-medium flex items-center gap-2.5">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>{busyAction}</span>
          </div>
        )}

        {errorMsg && (
          <div className="px-4 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={clearError}
              className="p-0.5 rounded hover:bg-rose-500/20 transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {loading && !bundle ? (
          <div className="py-24 flex items-center justify-center text-zinc-500 text-xs gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading project workspace...</span>
          </div>
        ) : notFound ? (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-12 text-center space-y-3">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Project not found
            </h2>
            <p className="text-xs text-zinc-500">
              This project may have been deleted or the URL is invalid.
            </p>
            <Link
              href="/"
              className="inline-flex items-center px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black"
            >
              Return to Projects
            </Link>
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ projectId: string }>();
  const projectId = typeof params?.projectId === "string" ? params.projectId : "";

  return (
    <ProjectWorkspaceProvider projectId={projectId}>
      <ProjectShell>{children}</ProjectShell>
    </ProjectWorkspaceProvider>
  );
}
