"use client";

import React, { useRef, useState } from "react";
import {
  Download,
  Upload,
  Plus,
  Sparkles,
  Trash2,
  Search,
  Loader2,
  X,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { qaApi, type TestCaseRecord } from "../lib/api";

const STATUS_OPTIONS = ["Not Run", "Passed", "Failed", "Blocked"] as const;

function normalizeStatus(status?: string): (typeof STATUS_OPTIONS)[number] {
  const v = (status || "").trim().toLowerCase();
  if (v === "passed" || v === "pass") return "Passed";
  if (v === "failed" || v === "fail") return "Failed";
  if (v === "blocked") return "Blocked";
  return "Not Run";
}

interface TestCasesTableProps {
  projectId: string;
  projectName: string;
  testCases: TestCaseRecord[];
  modules: string[];
  onRefresh: () => Promise<void>;
}

export default function TestCasesTable({
  projectId,
  projectName,
  testCases,
  modules,
  onRefresh,
}: TestCasesTableProps) {
  const [selectedModule, setSelectedModule] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [modulePrompt, setModulePrompt] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);

  // Add Test Case form state
  const [newMod, setNewMod] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newPriority, setNewPriority] = useState<"Critical" | "High" | "Medium" | "Low">("High");
  const [newPreconditions, setNewPreconditions] = useState("");
  const [newSteps, setNewSteps] = useState("");
  const [newTestData, setNewTestData] = useState("");
  const [newExpected, setNewExpected] = useState("");
  const [newNotes, setNewNotes] = useState("");

  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (type: "ok" | "err", text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const statusCounts = {
    Passed: testCases.filter((tc) => normalizeStatus(tc.status) === "Passed").length,
    Failed: testCases.filter((tc) => normalizeStatus(tc.status) === "Failed").length,
    Blocked: testCases.filter((tc) => normalizeStatus(tc.status) === "Blocked").length,
    "Not Run": testCases.filter((tc) => normalizeStatus(tc.status) === "Not Run").length,
  };

  const filtered = testCases.filter((tc) => {
    const mod = tc.module_name || tc.scenario || "General";
    if (selectedModule !== "ALL" && mod !== selectedModule) return false;
    if (statusFilter !== "ALL" && normalizeStatus(tc.status) !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        tc.code.toLowerCase().includes(q) ||
        mod.toLowerCase().includes(q) ||
        tc.title.toLowerCase().includes(q) ||
        (tc.notes_bug_id || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleInlinePatch = async (tcId: string, patch: Partial<TestCaseRecord>) => {
    try {
      await qaApi.updateTestCase(projectId, tcId, patch);
      await onRefresh();
    } catch (err) {
      showToast("err", (err as Error).message);
    }
  };

  const handleDelete = async (tcId: string) => {
    try {
      await qaApi.deleteTestCase(projectId, tcId);
      await onRefresh();
    } catch (err) {
      showToast("err", (err as Error).message);
    }
  };

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy("Importing CSV test cases...");
    try {
      const res = await qaApi.importTestCasesCsv(projectId, file);
      await onRefresh();
      showToast("ok", `Imported ${res.importedCount} test case(s) from ${file.name}`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusy(null);
      if (csvInputRef.current) csvInputRef.current.value = "";
    }
  };

  const handleGenerateModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modulePrompt.trim()) return;
    setBusy(`Generating test cases for "${modulePrompt.trim()}"...`);
    try {
      const res = await qaApi.generateTestCases(projectId, {
        module_name: modulePrompt.trim(),
        append: true,
      });
      await onRefresh();
      setSelectedModule(modulePrompt.trim());
      setModulePrompt("");
      showToast("ok", `Generated ${res.testCases.length} test cases for module`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newExpected.trim()) return;
    setBusy("Saving test case...");
    try {
      await qaApi.createTestCase(projectId, {
        module_name: newMod.trim() || (selectedModule !== "ALL" ? selectedModule : "General"),
        title: newTitle.trim(),
        priority: newPriority,
        preconditions: newPreconditions
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
        steps: newSteps
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
        test_data: newTestData.trim(),
        expected_result: newExpected.trim(),
        notes_bug_id: newNotes.trim(),
      });
      await onRefresh();
      setShowAddModal(false);
      setNewMod("");
      setNewTitle("");
      setNewPreconditions("");
      setNewSteps("");
      setNewTestData("");
      setNewExpected("");
      setNewNotes("");
      showToast("ok", "Test case created");
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const exportUrl = qaApi.exportTestCasesCsvUrl(
    projectId,
    selectedModule !== "ALL" ? selectedModule : undefined
  );

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Test Cases by Module / Feature — {projectName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {filtered.length} of {testCases.length} test case(s) • Execution statuses are tracked independently of Kanban tasks.
            </p>
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              {(["Passed", "Failed", "Blocked", "Not Run"] as const).map((st) => {
                const active = statusFilter === st;
                const tone =
                  st === "Passed"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : st === "Failed"
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                    : st === "Blocked"
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300";
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(active ? "ALL" : st)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition ${tone} ${
                      active ? "ring-1 ring-offset-1 ring-zinc-400 dark:ring-offset-slate-900" : "opacity-85 hover:opacity-100"
                    }`}
                  >
                    {st}: <span className="font-mono font-semibold">{statusCounts[st]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvImport}
              className="hidden"
            />
            <button
              onClick={() => csvInputRef.current?.click()}
              disabled={Boolean(busy)}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import CSV</span>
            </button>

            <a
              href={exportUrl}
              download
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV{selectedModule !== "ALL" ? ` (${selectedModule})` : ""}</span>
            </a>

            <button
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Row</span>
            </button>
          </div>
        </div>

        {/* Module Pills + Generate for Module + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setSelectedModule("ALL")}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                selectedModule === "ALL"
                  ? "bg-slate-900 dark:bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              All Modules ({testCases.length})
            </button>
            {modules.map((mod) => {
              const count = testCases.filter(
                (t) => (t.module_name || t.scenario || "General") === mod
              ).length;
              return (
                <button
                  key={mod}
                  onClick={() => setSelectedModule(mod)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    selectedModule === mod
                      ? "bg-slate-900 dark:bg-blue-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {mod} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleGenerateModule} className="flex items-center space-x-1.5">
              <input
                type="text"
                value={modulePrompt}
                onChange={(e) => setModulePrompt(e.target.value)}
                placeholder="Module name (e.g. Auth, Billing)..."
                className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 w-48"
              />
              <button
                type="submit"
                disabled={Boolean(busy) || !modulePrompt.trim()}
                className="inline-flex items-center space-x-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
              >
                <Sparkles className="w-3 h-3" />
                <span>AI Generate</span>
              </button>
            </form>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">All Status</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, title, bug..."
                className="pl-7 pr-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 w-44"
              />
            </div>
          </div>
        </div>
      </div>

      {busy && (
        <div className="px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 text-xs font-semibold flex items-center space-x-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{busy}</span>
        </div>
      )}

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center space-x-2 ${
            notice.type === "ok"
              ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
          }`}
        >
          {notice.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Exact 11-Column Test Case Matrix Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300">
                <th className="py-3 px-3 font-bold whitespace-nowrap">Test Case ID</th>
                <th className="py-3 px-3 font-bold whitespace-nowrap">Module / Feature</th>
                <th className="py-3 px-3 font-bold min-w-[180px]">Test Title</th>
                <th className="py-3 px-3 font-bold whitespace-nowrap">Priority</th>
                <th className="py-3 px-3 font-bold min-w-[160px]">Preconditions</th>
                <th className="py-3 px-3 font-bold min-w-[220px]">Test Steps</th>
                <th className="py-3 px-3 font-bold min-w-[140px]">Test Data</th>
                <th className="py-3 px-3 font-bold min-w-[180px]">Expected Result</th>
                <th className="py-3 px-3 font-bold min-w-[160px]">Actual Result</th>
                <th className="py-3 px-3 font-bold whitespace-nowrap">Status</th>
                <th className="py-3 px-3 font-bold min-w-[140px]">Notes / Bug ID</th>
                <th className="py-3 px-2 font-bold"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={12}
                    className="py-12 text-center text-slate-500 dark:text-slate-400 text-xs"
                  >
                    No test cases yet. Generate with AI, import a CSV file, or click &ldquo;Add Row&rdquo;.
                  </td>
                </tr>
              ) : (
                filtered.map((tc) => (
                  <tr
                    key={tc.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top"
                  >
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {tc.code}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-semibold text-[11px]">
                        {tc.module_name || tc.scenario || "General"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                      {tc.title}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          tc.priority === "Critical"
                            ? "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
                            : tc.priority === "High"
                            ? "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300"
                            : tc.priority === "Medium"
                            ? "bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        {tc.priority}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                      {(tc.preconditions || []).join("\n") || "—"}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                      {tc.steps?.length ? (
                        <ol className="list-decimal list-inside space-y-0.5">
                          {tc.steps.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ol>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                      {tc.test_data || "—"}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                      {tc.expected_result}
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="text"
                        defaultValue={tc.actual_result || ""}
                        placeholder="Record result..."
                        onBlur={(e) => {
                          if (e.target.value !== (tc.actual_result || "")) {
                            handleInlinePatch(tc.id, { actual_result: e.target.value });
                          }
                        }}
                        className="w-full px-2 py-1 text-xs rounded border border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-500 bg-transparent focus:bg-white dark:focus:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-hidden"
                      />
                    </td>
                    <td className="py-2 px-2 whitespace-nowrap">
                      {(() => {
                        const normStatus = normalizeStatus(tc.status);
                        return (
                          <select
                            value={normStatus}
                            onChange={(e) => handleInlinePatch(tc.id, { status: e.target.value })}
                            className={`px-2 py-1 rounded text-[11px] font-semibold border focus:outline-hidden ${
                              normStatus === "Passed"
                                ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800"
                                : normStatus === "Failed"
                                ? "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800"
                                : normStatus === "Blocked"
                                ? "bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800"
                                : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                            }`}
                          >
                            {STATUS_OPTIONS.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        );
                      })()}
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="text"
                        defaultValue={tc.notes_bug_id || ""}
                        placeholder="BUG-123 / note..."
                        onBlur={(e) => {
                          if (e.target.value !== (tc.notes_bug_id || "")) {
                            handleInlinePatch(tc.id, { notes_bug_id: e.target.value });
                          }
                        }}
                        className="w-full px-2 py-1 text-xs font-mono rounded border border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-500 bg-transparent focus:bg-white dark:focus:bg-slate-800 text-slate-700 dark:text-slate-300 focus:outline-hidden"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <button
                        onClick={() => handleDelete(tc.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                        title="Delete test case"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Test Case Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateManual}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl max-w-xl w-full shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Add Test Case
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Module / Feature
                  </label>
                  <input
                    type="text"
                    value={newMod}
                    onChange={(e) => setNewMod(e.target.value)}
                    placeholder="e.g., Authentication"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Priority
                  </label>
                  <select
                    value={newPriority}
                    onChange={(e) =>
                      setNewPriority(e.target.value as "Critical" | "High" | "Medium" | "Low")
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Test Title
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Concise test case title"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  required
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Preconditions (one per line)
                </label>
                <textarea
                  rows={2}
                  value={newPreconditions}
                  onChange={(e) => setNewPreconditions(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Test Steps (one per line)
                </label>
                <textarea
                  rows={3}
                  value={newSteps}
                  onChange={(e) => setNewSteps(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Test Data
                  </label>
                  <input
                    type="text"
                    value={newTestData}
                    onChange={(e) => setNewTestData(e.target.value)}
                    placeholder="email, payload, etc."
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Notes / Bug ID
                  </label>
                  <input
                    type="text"
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="Optional note or bug ref"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Expected Result
                </label>
                <textarea
                  rows={2}
                  value={newExpected}
                  onChange={(e) => setNewExpected(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  required
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end space-x-2 bg-slate-50 dark:bg-slate-800/60">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(busy)}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                Save Test Case
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
