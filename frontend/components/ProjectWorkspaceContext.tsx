"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  qaApi,
  type DynamicAgent,
  type HealthResponse,
  type ProjectBundle,
  type ProjectRecord,
} from "../lib/api";

interface ProjectWorkspaceContextValue {
  projectId: string;
  projects: ProjectRecord[];
  bundle: ProjectBundle | null;
  agents: DynamicAgent[];
  health: HealthResponse | null;
  loading: boolean;
  notFound: boolean;
  busyAction: string | null;
  errorMsg: string | null;
  agentsPaused: boolean;
  togglingPause: boolean;
  clearError: () => void;
  togglePauseAgents: () => Promise<void>;
  refreshBundle: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  refreshAgents: () => Promise<void>;
  runAction: (label: string, fn: () => Promise<void>) => Promise<void>;
}

const ProjectWorkspaceContext = createContext<ProjectWorkspaceContextValue | null>(null);

export function ProjectWorkspaceProvider({
  projectId,
  children,
}: {
  projectId: string;
  children: React.ReactNode;
}) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [bundle, setBundle] = useState<ProjectBundle | null>(null);
  const [agents, setAgents] = useState<DynamicAgent[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [agentsPaused, setAgentsPaused] = useState(false);
  const [togglingPause, setTogglingPause] = useState(false);

  const refreshHealth = useCallback(async () => {
    try {
      const h = await qaApi.health();
      setHealth(h);
      if (typeof h.globalAiPaused === "boolean") {
        setAgentsPaused(h.globalAiPaused);
      }
    } catch {
      setHealth(null);
    }
  }, []);

  const togglePauseAgents = useCallback(async () => {
    setTogglingPause(true);
    setErrorMsg(null);
    try {
      const nextPaused = !agentsPaused;
      const res = await qaApi.setKillSwitch({ global_ai_paused: nextPaused });
      setAgentsPaused(Boolean(res.settings.global_ai_paused));
      await refreshHealth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setTogglingPause(false);
    }
  }, [agentsPaused, refreshHealth]);

  const refreshProjects = useCallback(async () => {
    try {
      const { projects: list } = await qaApi.listProjects();
      setProjects(list);
    } catch {
      // backend offline
    }
  }, []);

  const refreshAgents = useCallback(async () => {
    try {
      const { agents: list } = await qaApi.listAgents();
      setAgents(list);
    } catch {
      // backend offline
    }
  }, []);

  const refreshBundle = useCallback(async () => {
    if (!projectId) return;
    try {
      const data = await qaApi.getProjectBundle(projectId);
      setBundle(data);
      setNotFound(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes("not found") || msg.includes("404")) {
        setNotFound(true);
      }
      setBundle(null);
    }
  }, [projectId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    setErrorMsg(null);

    Promise.all([
      refreshHealth(),
      refreshProjects(),
      refreshAgents(),
      refreshBundle(),
    ]).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [projectId, refreshHealth, refreshProjects, refreshAgents, refreshBundle]);

  // Live polling (every 3s while tab is visible) so MCP orchestration updates appear immediately
  useEffect(() => {
    if (!projectId) return;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        refreshBundle();
        refreshHealth();
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [projectId, refreshBundle, refreshHealth]);

  const runAction = useCallback(async (label: string, fn: () => Promise<void>) => {
    setBusyAction(label);
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }, []);

  return (
    <ProjectWorkspaceContext.Provider
      value={{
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
        clearError: () => setErrorMsg(null),
        togglePauseAgents,
        refreshBundle,
        refreshProjects,
        refreshAgents,
        runAction,
      }}
    >
      {children}
    </ProjectWorkspaceContext.Provider>
  );
}

export function useProjectWorkspace() {
  const ctx = useContext(ProjectWorkspaceContext);
  if (!ctx) {
    throw new Error("useProjectWorkspace must be used within ProjectWorkspaceProvider");
  }
  return ctx;
}
