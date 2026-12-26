"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Link2, Sparkles, X } from "lucide-react";
import { qaApi } from "../../../../lib/api";
import { useProjectWorkspace } from "../../../../components/ProjectWorkspaceContext";
import TestCasesTable from "../../../../components/TestCasesTable";

export default function ProjectTestCasesPage() {
  const { projectId, bundle, busyAction, refreshBundle, runAction } = useProjectWorkspace();
  const searchParams = useSearchParams();
  const taskIdFilter = searchParams.get("taskId");

  const parentTask = useMemo(() => {
    if (!bundle || !taskIdFilter) return null;
    return bundle.tickets.find((t) => t.id === taskIdFilter) || null;
  }, [bundle, taskIdFilter]);

  const visibleTestCases = useMemo(() => {
    if (!bundle) return [];
    if (!taskIdFilter) return bundle.testCases;
    const isPlanningActivity =
      parentTask?.metadata?.syncKey === "activity:test_case_generation";
    return bundle.testCases.filter((tc) =>
      isPlanningActivity
        ? tc.parent_task_id === taskIdFilter || !tc.parent_task_id
        : tc.parent_task_id === taskIdFilter
    );
  }, [bundle, taskIdFilter, parentTask]);

  const modules = useMemo(() => {
    const set = new Set<string>();
    for (const tc of visibleTestCases) {
      set.add(tc.module_name || tc.scenario || "General");
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [visibleTestCases]);

  if (!bundle) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Test Cases
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Track generated and manual test cases by module, priority, steps, and independent execution status (Passed, Failed, Blocked, Not Run).
          </p>
        </div>

        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() =>
            runAction("Generating test cases from codebase and requirements...", async () => {
              await qaApi.generateTestCases(projectId);
              await refreshBundle();
            })
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50 transition"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{bundle.testCases.length ? "Regenerate Suite" : "Generate Test Cases"}</span>
        </button>
      </div>

      {taskIdFilter && (
        <div className="px-4 py-2.5 rounded-lg bg-blue-500/10 border border-blue-500/25 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300">
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              Filtered by parent Kanban task:{" "}
              <strong className="font-mono">
                {parentTask ? `${parentTask.ticket_key} — ${parentTask.title}` : taskIdFilter}
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href={`/projects/${projectId}/kanban`}
              className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:underline"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Back to Kanban</span>
            </Link>
            <Link
              href={`/projects/${projectId}/test-cases`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <X className="w-3 h-3" />
              <span>Show all</span>
            </Link>
          </div>
        </div>
      )}

      <TestCasesTable
        projectId={projectId}
        projectName={bundle.project.name}
        testCases={visibleTestCases}
        modules={modules}
        onRefresh={refreshBundle}
      />
    </div>
  );
}
