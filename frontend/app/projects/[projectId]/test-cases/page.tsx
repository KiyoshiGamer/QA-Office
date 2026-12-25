"use client";

import React, { useMemo } from "react";
import { Sparkles } from "lucide-react";
import { qaApi } from "../../../../lib/api";
import { useProjectWorkspace } from "../../../../components/ProjectWorkspaceContext";
import TestCasesTable from "../../../../components/TestCasesTable";

export default function ProjectTestCasesPage() {
  const { projectId, bundle, busyAction, refreshBundle, runAction } = useProjectWorkspace();

  const modules = useMemo(() => {
    if (!bundle) return [];
    const set = new Set<string>();
    for (const tc of bundle.testCases) {
      set.add(tc.module_name || tc.scenario || "General");
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [bundle]);

  if (!bundle) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Test Cases
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Organize generated and manual test cases by module, priority, steps, and execution status.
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

      <TestCasesTable
        projectId={projectId}
        projectName={bundle.project.name}
        testCases={bundle.testCases}
        modules={modules}
        onRefresh={refreshBundle}
      />
    </div>
  );
}
