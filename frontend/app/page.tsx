"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bot,
  Database,
  Kanban,
  Layers,
  Server,
  Workflow,
} from "lucide-react";
import {
  qaApi,
  type DynamicAgent,
  type HealthResponse,
  type KanbanColumnId,
  type ProjectBundle,
  type ProjectRecord,
} from "../lib/api";
import WorkflowWorkspace from "../components/WorkflowWorkspace";
import KanbanBoard from "../components/KanbanBoard";
import AgentStudio from "../components/AgentStudio";

type ActiveTab = "workflow" | "kanban" | "agents";

export default function QAOfficeHomePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("workflow");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [agents, setAgents] = useState<DynamicAgent[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<ProjectBundle | null>(null);
  const [syncingKanban, setSyncingKanban] = useState(false);

  const loadHealth = useCallback(async () => {
    try {
      const h = await qaApi.health();
      setHealth(h);
    } catch {
      setHealth(null);
    }
  }, []);

  const loadAgents = useCallback(async () => {
    try {
      const { agents: list } = await qaApi.listAgents();
      setAgents(list);
    } catch {
      // Backend offline
    }
  }, []);

  const loadBundle = useCallback(async (projectId: string) => {
    try {
      const data = await qaApi.getProjectBundle(projectId);
      setBundle(data);
    } catch {
      setBundle(null);
    }
  }, []);

  const loadProjects = useCallback(
    async (selectId?: string) => {
      try {
        const { projects: list } = await qaApi.listProjects();
        setProjects(list);
        const nextId = selectId || activeProjectId || list[0]?.id || null;
        setActiveProjectId(nextId);
        if (nextId) {
          await loadBundle(nextId);
        } else {
          setBundle(null);
        }
      } catch {
        // Backend offline
      }
    },
    [activeProjectId, loadBundle]
  );

  useEffect(() => {
    loadHealth();
    loadAgents();
    loadProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectProject = async (projectId: string) => {
    setActiveProjectId(projectId);
    await loadBundle(projectId);
  };

  const handleMoveTicket = async (ticketId: string, columnId: KanbanColumnId) => {
    if (!activeProjectId) return;
    await qaApi.moveKanbanTicket(activeProjectId, ticketId, columnId);
    await loadBundle(activeProjectId);
  };

  const handleSyncBoard = async () => {
    if (!activeProjectId) return;
    setSyncingKanban(true);
    try {
      await qaApi.populateKanban(activeProjectId);
      await loadBundle(activeProjectId);
    } finally {
      setSyncingKanban(false);
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-50">
      {/* Top Navbar */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white font-bold text-lg shadow-xs">
              Q
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="font-bold text-slate-900 text-lg tracking-tight">QA-Office</h1>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  PERN Stack
                </span>
              </div>
              <p className="text-xs text-slate-500">
                7-Step AI QA Platform • Dynamic Customizable Agents
              </p>
            </div>
          </div>

          {/* Primary Navigation Tabs */}
          <nav className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => setActiveTab("workflow")}
              className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                activeTab === "workflow"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Workflow className="w-3.5 h-3.5" />
              <span>7-Step Workflow</span>
            </button>

            <button
              onClick={() => setActiveTab("kanban")}
              className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                activeTab === "kanban"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Kanban className="w-3.5 h-3.5" />
              <span>Kanban Board</span>
              {bundle?.tickets.length ? (
                <span className="px-1.5 py-0.2 rounded-full bg-blue-100 text-blue-700 text-[10px]">
                  {bundle.tickets.length}
                </span>
              ) : null}
            </button>

            <button
              onClick={() => setActiveTab("agents")}
              className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                activeTab === "agents"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>Dynamic Agents</span>
              <span className="px-1.5 py-0.2 rounded-full bg-slate-200 text-slate-700 text-[10px]">
                {agents.length}
              </span>
            </button>
          </nav>

          {/* Live PERN Connection Status */}
          <div className="flex items-center space-x-2">
            <div
              className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                health?.databaseConnected
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-amber-50 text-amber-700 border-amber-200"
              }`}
              title={
                health?.databaseConnected
                  ? "Express API & PostgreSQL Connected"
                  : "Start Express backend (`npm run dev:backend`) to connect PostgreSQL"
              }
            >
              {health?.databaseConnected ? (
                <Database className="w-3.5 h-3.5" />
              ) : (
                <Server className="w-3.5 h-3.5" />
              )}
              <span>
                {health?.databaseConnected ? "PERN API + PostgreSQL Online" : "Backend Offline"}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === "workflow" && (
          <WorkflowWorkspace
            projects={projects}
            activeProjectId={activeProjectId}
            bundle={bundle}
            agents={agents}
            onSelectProject={handleSelectProject}
            onRefreshProjects={loadProjects}
            onRefreshBundle={() => (activeProjectId ? loadBundle(activeProjectId) : Promise.resolve())}
            onOpenAgentStudio={() => setActiveTab("agents")}
          />
        )}

        {activeTab === "kanban" && (
          <div className="space-y-4">
            {!activeProjectId ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
                <Layers className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm text-slate-600 font-medium">
                  Connect a project repository in the 7-Step Workflow tab to populate your Kanban board.
                </p>
                <button
                  onClick={() => setActiveTab("workflow")}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                >
                  Open 7-Step Workflow
                </button>
              </div>
            ) : (
              <KanbanBoard
                tickets={bundle?.tickets || []}
                onMoveTicket={handleMoveTicket}
                onSyncBoard={handleSyncBoard}
                syncing={syncingKanban}
              />
            )}
          </div>
        )}

        {activeTab === "agents" && (
          <AgentStudio agents={agents} onAgentsChanged={loadAgents} />
        )}
      </main>
    </div>
  );
}
