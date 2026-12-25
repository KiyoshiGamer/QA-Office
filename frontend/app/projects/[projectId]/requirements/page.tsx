"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  FileUp,
  FileText,
  Trash2,
  Link2,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  Clock,
} from "lucide-react";
import { qaApi, type RequirementDocumentRecord, type TestCaseRecord } from "../../../../lib/api";
import { useProjectWorkspace } from "../../../../components/ProjectWorkspaceContext";

function computeTraceability(
  doc: RequirementDocumentRecord,
  testCases: TestCaseRecord[]
): TestCaseRecord[] {
  const haystack = `${doc.title} ${doc.content}`.toLowerCase();
  const titleWords = doc.title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);

  return testCases.filter((tc) => {
    const mod = (tc.module_name || tc.scenario || "").toLowerCase();
    if (mod && mod !== "general" && haystack.includes(mod)) return true;
    const tcText = `${tc.title} ${tc.description || ""}`.toLowerCase();
    return titleWords.some((word) => tcText.includes(word));
  });
}

export default function ProjectRequirementsPage() {
  const { projectId, bundle, busyAction, refreshBundle, runAction } = useProjectWorkspace();

  const [title, setTitle] = useState("");
  const [docType, setDocType] = useState(
    bundle?.project.settings?.defaultRequirementFormat || "SRS"
  );
  const [content, setContent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);

  const traceability = useMemo(() => {
    if (!bundle) return [];
    return bundle.requirements.map((doc) => ({
      doc,
      linkedCases: computeTraceability(doc, bundle.testCases),
    }));
  }, [bundle]);

  if (!bundle) return null;

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file && !content.trim()) return;

    await runAction("Uploading requirement document...", async () => {
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("title", title.trim() || file.name);
        fd.append("doc_type", docType);
        if (content.trim()) fd.append("content", content);
        await qaApi.uploadRequirementFile(projectId, fd);
        setFile(null);
      } else {
        await qaApi.uploadRequirementText(projectId, {
          title: title.trim() || "Requirements Specification",
          doc_type: docType,
          content,
        });
      }
      setTitle("");
      setContent("");
      await refreshBundle();
    });
  };

  const handleDelete = async (docId: string) => {
    await runAction("Removing requirement document...", async () => {
      await qaApi.deleteRequirement(projectId, docId);
      await refreshBundle();
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Requirements
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Upload SRS, BRD, PRD, or user stories and track requirement-to-test-case traceability.
          </p>
        </div>

        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() =>
            runAction("Generating test cases from requirements...", async () => {
              await qaApi.generateTestCases(projectId);
              await refreshBundle();
            })
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50 transition"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Generate Test Cases from Docs</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Upload Form */}
        <form
          onSubmit={handleUpload}
          className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Upload Requirement Document
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Attach a specification file or paste acceptance criteria directly.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Document Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Auth & Billing SRS"
                className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Type
              </label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
              >
                <option value="SRS">SRS</option>
                <option value="BRD">BRD</option>
                <option value="PRD">PRD</option>
                <option value="User Stories">User Stories</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              File Upload (Optional)
            </label>
            <input
              type="file"
              accept=".md,.txt,.json,.csv,.html,.xml"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-zinc-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-zinc-100 dark:file:bg-zinc-900 file:text-zinc-800 dark:file:text-zinc-200 border border-zinc-200 dark:border-zinc-800 rounded-lg p-1.5"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Specification / Acceptance Criteria
            </label>
            <textarea
              rows={6}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Paste requirements, user stories, or acceptance criteria..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
            />
          </div>

          <button
            type="submit"
            disabled={Boolean(busyAction) || (!file && !content.trim())}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50 transition"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>Save Requirement Document</span>
          </button>
        </form>

        {/* Right: Uploaded Documents & Traceability */}
        <div className="lg:col-span-7 space-y-5">
          {/* Uploaded Documents */}
          <section className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Uploaded Documents ({bundle.requirements.length})
              </h2>
            </div>

            {bundle.requirements.length === 0 ? (
              <div className="p-10 text-center text-xs text-zinc-500">
                No requirement documents uploaded yet. Upload an SRS, BRD, or user stories on the left.
              </div>
            ) : (
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800/80">
                {bundle.requirements.map((doc) => {
                  const isExpanded = expandedDocId === doc.id;
                  return (
                    <div key={doc.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-zinc-400 shrink-0" />
                            <button
                              type="button"
                              onClick={() => setExpandedDocId(isExpanded ? null : doc.id)}
                              className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:underline text-left truncate"
                            >
                              {doc.title}
                            </button>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400">
                              {doc.doc_type}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-500 flex items-center gap-2 mt-1 pl-6">
                            <Clock className="w-3 h-3" />
                            <span>{new Date(doc.created_at).toLocaleString()}</span>
                            {doc.file_name && (
                              <>
                                <span>•</span>
                                <span className="font-mono">{doc.file_name}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDelete(doc.id)}
                          title="Delete document"
                          className="p-1.5 rounded-md text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 transition shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <p
                        className={`text-xs text-zinc-600 dark:text-zinc-400 pl-6 whitespace-pre-wrap ${
                          isExpanded ? "" : "line-clamp-2"
                        }`}
                      >
                        {doc.content}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Requirement-to-Test-Case Traceability Matrix */}
          <section className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-zinc-400" />
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Requirement-to-Test-Case Traceability
                </h2>
              </div>
              <Link
                href={`/projects/${projectId}/test-cases`}
                className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
              >
                <span>All Test Cases ({bundle.testCases.length})</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {traceability.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">
                Upload requirements and generate test cases to view traceability coverage.
              </div>
            ) : (
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800/80">
                {traceability.map(({ doc, linkedCases }) => (
                  <div key={doc.id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400">
                          {doc.doc_type}
                        </span>
                        <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {doc.title}
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono shrink-0 ${
                          linkedCases.length > 0
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {linkedCases.length} mapped
                      </span>
                    </div>

                    {linkedCases.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {linkedCases.slice(0, 8).map((tc) => (
                          <Link
                            key={tc.id}
                            href={`/projects/${projectId}/test-cases`}
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 hover:border-zinc-400 dark:hover:border-zinc-600 text-[11px] transition"
                          >
                            <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                              {tc.code}
                            </span>
                            <span className="text-zinc-500 truncate max-w-[180px]">
                              {tc.title}
                            </span>
                          </Link>
                        ))}
                        {linkedCases.length > 8 && (
                          <span className="px-2 py-1 text-[11px] text-zinc-500">
                            +{linkedCases.length - 8} more
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-zinc-500">
                        No matching test cases yet. Generate test cases to establish traceability.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
