"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, FolderCode, Table2 } from "lucide-react";
import { qaApi, type ProjectRecord, type TestCaseRecord } from "../../lib/api";
import TestCasesTable from "../../components/TestCasesTable";
import ThemeToggle from "../../components/ThemeToggle";

export default function TestCasesPage() {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [testCases, setTestCases] = useState<TestCaseRecord[]>([]);
  const [modules, setModules] = useState<string[]>([]);

  const loadTestCases = useCallback(async (projectId: string) => {
    if (!projectId) {
      setTestCases([]);
      setModules([]);
      return;
    }
    const res = await qaApi.listTestCases(projectId);
    setTestCases(res.testCases);
    setModules(res.modules);
  }, []);

  useEffect(() => {
    qaApi
      .listProjects()
      .then(({ projects: list }) => {
        setProjects(list);
        if (list[0]?.id) {
          setSelectedProjectId(list[0].id);
          loadTestCases(list[0].id);
        }
      })
      .catch(() => {});
  }, [loadTestCases]);

  const activeProject = projects.find((p) => p.id === selectedProjectId);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <Link
              href="/"
              className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Dashboard</span>
            </Link>
            <div className="flex items-center space-x-2">
              <Table2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                QA-Office • Test Cases by Module
              </h1>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            {projects.length > 0 && (
              <div className="flex items-center space-x-2">
                <FolderCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <select
                  value={selectedProjectId}
                  onChange={(e) => {
                    setSelectedProjectId(e.target.value);
                    loadTestCases(e.target.value);
                  }}
                  className="text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-900 dark:text-slate-100"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {activeProject ? (
          <TestCasesTable
            projectId={activeProject.id}
            projectName={activeProject.name}
            testCases={testCases}
            modules={modules}
            onRefresh={() => loadTestCases(activeProject.id)}
          />
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No projects connected yet. Connect a project repository on the dashboard first.
            </p>
            <Link
              href="/"
              className="inline-block px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              Go to Dashboard
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
