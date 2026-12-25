"use client";

import React, { useState } from "react";
import {
  ScanSearch,
  ListChecks,
  Code2,
  Play,
  RefreshCw,
  CheckCircle2,
  Circle,
  Loader2,
} from "lucide-react";
import { qaApi, type KanbanColumnId } from "../../../../lib/api";
import { useProjectWorkspace } from "../../../../components/ProjectWorkspaceContext";
import KanbanBoard from "../../../../components/KanbanBoard";

const PIPELINE_STAGES = [
  { step: 1, label: "Repo Connected" },
  { step: 2, label: "Codebase Scan" },
  { step: 3, label: "Requirements" },
  { step: 4, label: "Test Cases" },
  { step: 5, label: "Playwright Scripts" },
  { step: 6, label: "Kanban Tasks" },
  { step: 7, label: "Run & Report" },
];

export default function ProjectKanbanPage() {
  const { projectId, bundle, busyAction, refreshBundle, runAction } = useProjectWorkspace();
  const [syncing, setSyncing] = useState(false);

  if (!bundle) return null;

  const stageCompletion: Record<number, boolean> = {
    1: Boolean(bundle.project),
    2: Boolean(bundle.latestScan),
    3: bundle.requirements.length > 0,
    4: bundle.testCases.length > 0,
    5: bundle.scripts.length > 0,
    6: bundle.tickets.length > 0,
    7: Boolean(bundle.latestRun || bundle.latestReport),
  };

  const handleMoveTicket = async (ticketId: string, columnId: KanbanColumnId) => {
    await qaApi.moveKanbanTicket(projectId, ticketId, columnId);
    await refreshBundle();
  };

  const handleRetryTicket = async (ticketId: string) => {
    await qaApi.retryKanbanTicket(projectId, ticketId);
    await refreshBundle();
  };

  const handleSyncBoard = async () => {
    setSyncing(true);
    try {
      await qaApi.populateKanban(projectId);
      await refreshBundle();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Orchestration Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Kanban Board
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Track AI agent task execution statuses while monitoring overall 7-step project pipeline progress.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() =>
              runAction("Scanning codebase...", async () => {
                await qaApi.scanCodebase(projectId);
                await refreshBundle();
              })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-50 transition"
          >
            <ScanSearch className="w-3.5 h-3.5" />
            <span>Scan</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() =>
              runAction("Generating test cases...", async () => {
                await qaApi.generateTestCases(projectId);
                await refreshBundle();
              })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-50 transition"
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Generate Cases</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() =>
              runAction("Building Playwright scripts...", async () => {
                await qaApi.generateScripts(projectId);
                await refreshBundle();
              })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-50 transition"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Build Scripts</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() =>
              runAction("Running full 7-step QA pipeline...", async () => {
                await qaApi.runFullPipeline(projectId);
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
            <span>Run All Steps</span>
          </button>
        </div>
      </div>

      {/* Compact 7-Step Workflow Progress Strip */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] px-4 py-3 overflow-x-auto">
        <div className="flex items-center justify-between gap-2 min-w-[680px]">
          {PIPELINE_STAGES.map((stage, idx) => {
            const done = Boolean(stageCompletion[stage.step]);
            return (
              <React.Fragment key={stage.step}>
                <div className="flex items-center gap-1.5 text-xs whitespace-nowrap">
                  {done ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 text-zinc-300 dark:text-zinc-700 shrink-0" />
                  )}
                  <span
                    className={
                      done
                        ? "font-medium text-zinc-900 dark:text-zinc-100"
                        : "text-zinc-500 dark:text-zinc-500"
                    }
                  >
                    {stage.step}. {stage.label}
                  </span>
                </div>
                {idx < PIPELINE_STAGES.length - 1 && (
                  <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800 min-w-[12px]" />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Kanban Board */}
      <KanbanBoard
        tickets={bundle.tickets}
        onMoveTicket={handleMoveTicket}
        onRetryTicket={handleRetryTicket}
        onSyncBoard={handleSyncBoard}
        syncing={syncing || Boolean(busyAction)}
      />
    </div>
  );
}
