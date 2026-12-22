"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Laptop,
  Plus,
  Copy,
  Check,
  ShieldOff,
  Trash2,
  KeyRound,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  qaApi,
  type McpConnectionRecord,
  type McpCreateResponse,
  type ProjectRecord,
} from "../lib/api";

interface McpConnectionsPanelProps {
  projects: ProjectRecord[];
}

export default function McpConnectionsPanel({ projects }: McpConnectionsPanelProps) {
  const [connections, setConnections] = useState<McpConnectionRecord[]>([]);
  const [machineName, setMachineName] = useState("");
  const [clientType, setClientType] = useState<
    "antigravity" | "claude_code" | "cursor" | "codex" | "other"
  >("antigravity");
  const [defaultProjectId, setDefaultProjectId] = useState<string>("");
  const [created, setCreated] = useState<McpCreateResponse | null>(null);
  const [showManualJson, setShowManualJson] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await qaApi.listMcpConnections();
      setConnections(res.connections);
    } catch {
      // backend offline
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!machineName.trim()) return;
    setBusy(true);
    try {
      const res = await qaApi.createMcpConnection({
        machine_name: machineName.trim(),
        client_type: clientType,
        project_id: defaultProjectId || null,
      });
      setCreated(res);
      setMachineName("");
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (id: string) => {
    await qaApi.revokeMcpConnection(id);
    await load();
  };

  const handleDelete = async (id: string) => {
    await qaApi.deleteMcpConnection(id);
    await load();
  };

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center space-x-2">
          <Laptop className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Connect Antigravity on This Computer
          </h2>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
          Create a connection key for your computer, then paste the command into Antigravity so it can generate test cases and E2E tests directly into QA-Office.
        </p>
      </div>

      {/* Step 1: Create Connection */}
      <form
        onSubmit={handleCreate}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4"
      >
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Step 1: Name this computer
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              Computer Name
            </label>
            <input
              type="text"
              value={machineName}
              onChange={(e) => setMachineName(e.target.value)}
              placeholder="e.g., My Work Laptop"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              required
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              AI App
            </label>
            <select
              value={clientType}
              onChange={(e) =>
                setClientType(
                  e.target.value as "antigravity" | "claude_code" | "cursor" | "codex" | "other"
                )
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              <option value="antigravity">Antigravity</option>
              <option value="claude_code">Claude Code</option>
              <option value="cursor">Cursor</option>
              <option value="codex">Codex</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              Default Project (Optional)
            </label>
            <select
              value={defaultProjectId}
              onChange={(e) => setDefaultProjectId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              <option value="">Ask me each time</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy || !machineName.trim()}
            className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Create Connection</span>
          </button>
        </div>
      </form>

      {/* Step 2: Copy & Paste into Antigravity Prompt */}
      {created && (
        <div className="bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center space-x-2 text-emerald-900 dark:text-emerald-200 font-bold text-sm">
            <KeyRound className="w-4 h-4" />
            <span>Step 2: Copy &amp; paste this into a new Antigravity prompt</span>
          </div>

          <div className="relative">
            <button
              onClick={() => copyText("cmd", created.command)}
              className="absolute right-3 top-3 inline-flex items-center space-x-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
            >
              {copiedKey === "cmd" ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === "cmd" ? "Copied" : "Copy"}</span>
            </button>
            <pre className="p-4 pr-24 bg-slate-950 text-slate-100 rounded-xl text-xs font-mono overflow-x-auto leading-relaxed whitespace-pre-wrap break-all">
              {created.command}
            </pre>
          </div>

          <p className="text-xs text-emerald-900 dark:text-emerald-200">
            After pasting it in Antigravity, you can ask things like:{" "}
            <em>&ldquo;Use qa-office to create test cases for the Login module&rdquo;</em> or{" "}
            <em>&ldquo;Use qa-office to generate E2E tests for the entire project.&rdquo;</em>
          </p>

          <button
            type="button"
            onClick={() => setShowManualJson((v) => !v)}
            className="inline-flex items-center space-x-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300"
          >
            {showManualJson ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            <span>{showManualJson ? "Hide" : "Show"} Manual JSON Config (Advanced)</span>
          </button>

          {showManualJson && (
            <pre className="p-3 bg-slate-950 text-slate-200 rounded-xl text-[11px] font-mono overflow-x-auto">
              {JSON.stringify(created.snippets.http, null, 2)}
            </pre>
          )}
        </div>
      )}

      {/* Connected Computers */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Connected Computers ({connections.length})
        </h3>
        {connections.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-5 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
            No computers connected yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {connections.map((conn) => {
              const isRevoked = Boolean(conn.revoked_at);
              return (
                <div
                  key={conn.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {conn.machine_name}
                      </span>
                      <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {conn.client_type}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded ${
                          isRevoked
                            ? "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
                            : "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {isRevoked ? "Disconnected" : "Active"}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Last used:{" "}
                      {conn.last_seen_at
                        ? new Date(conn.last_seen_at).toLocaleString()
                        : "Not used yet"}
                    </div>
                  </div>

                  <div className="flex items-center space-x-1.5">
                    {!isRevoked && (
                      <button
                        onClick={() => handleRevoke(conn.id)}
                        className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-semibold"
                      >
                        <ShieldOff className="w-3 h-3" />
                        <span>Disconnect</span>
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(conn.id)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
