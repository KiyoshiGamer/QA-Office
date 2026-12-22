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
  Terminal,
  Globe,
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
  const [endpointUrl, setEndpointUrl] = useState("http://127.0.0.1:8008/api/mcp");
  const [machineName, setMachineName] = useState("");
  const [clientType, setClientType] = useState<
    "antigravity" | "claude_code" | "cursor" | "codex" | "other"
  >("antigravity");
  const [defaultProjectId, setDefaultProjectId] = useState<string>("");
  const [created, setCreated] = useState<McpCreateResponse | null>(null);
  const [snippetMode, setSnippetMode] = useState<"command" | "http" | "stdio">("command");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await qaApi.listMcpConnections();
      setConnections(res.connections);
      setEndpointUrl(res.endpointUrl);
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
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center space-x-2">
              <Laptop className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Per-Machine MCP Connections
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Connect Antigravity, Claude Code, Cursor, or Codex on each workstation with its own revocable machine token (same per-machine model as FlowForge).
            </p>
          </div>
          <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            HTTP MCP: {endpointUrl}
          </span>
        </div>
      </div>

      {/* Register Machine Form */}
      <form
        onSubmit={handleCreate}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4"
      >
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Add Machine Connection
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              Machine Name
            </label>
            <input
              type="text"
              value={machineName}
              onChange={(e) => setMachineName(e.target.value)}
              placeholder="e.g., Kirby-Windows-PC"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              required
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              AI Client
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
              <option value="codex">Codex CLI</option>
              <option value="other">Other MCP Client</option>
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
              <option value="">Any project (specify in prompt)</option>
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
            <span>Generate Machine Credential</span>
          </button>
        </div>
      </form>

      {/* One-time Setup Command & Config Snippet */}
      {created && (
        <div className="bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center space-x-2 text-emerald-900 dark:text-emerald-200 font-bold text-sm">
                <KeyRound className="w-4 h-4" />
                <span>Machine Credential Created for {created.connection.machine_name}</span>
              </div>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                Copy and paste this command directly into your{" "}
                <strong>
                  {created.connection.client_type === "claude_code" ? "Claude Code" : "Antigravity"}
                </strong>{" "}
                prompt. The raw token is shown only once.
              </p>
            </div>
            <div className="flex items-center space-x-1 bg-white dark:bg-slate-900 p-1 rounded-lg border border-emerald-200 dark:border-emerald-800">
              <button
                onClick={() => setSnippetMode("command")}
                className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded text-xs font-semibold ${
                  snippetMode === "command"
                    ? "bg-slate-900 dark:bg-blue-600 text-white"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <Terminal className="w-3 h-3" />
                <span>Prompt Command</span>
              </button>
              <button
                onClick={() => setSnippetMode("http")}
                className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded text-xs font-semibold ${
                  snippetMode === "http"
                    ? "bg-slate-900 dark:bg-blue-600 text-white"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <Globe className="w-3 h-3" />
                <span>JSON</span>
              </button>
              <button
                onClick={() => setSnippetMode("stdio")}
                className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded text-xs font-semibold ${
                  snippetMode === "stdio"
                    ? "bg-slate-900 dark:bg-blue-600 text-white"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <Terminal className="w-3 h-3" />
                <span>Stdio</span>
              </button>
            </div>
          </div>

          {(() => {
            const displayText =
              snippetMode === "command"
                ? created.command
                : JSON.stringify(
                    snippetMode === "http" ? created.snippets.http : created.snippets.stdio,
                    null,
                    2
                  );

            return (
              <div className="relative">
                <button
                  onClick={() => copyText("snippet", displayText)}
                  className="absolute right-3 top-3 inline-flex items-center space-x-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                >
                  {copiedKey === "snippet" ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKey === "snippet" ? "Copied" : "Copy"}</span>
                </button>
                <pre className="p-4 pr-24 bg-slate-950 text-slate-100 rounded-xl text-xs font-mono overflow-x-auto leading-relaxed whitespace-pre-wrap break-all">
                  {displayText}
                </pre>
              </div>
            );
          })()}

          {/* Concise Setup Steps */}
          <div className="bg-white/90 dark:bg-slate-900/90 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3.5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
            <div className="font-bold text-slate-900 dark:text-slate-100">Quick Setup:</div>
            <ol className="list-decimal list-inside space-y-1">
              <li>
                Click <strong>Copy</strong> on the <strong>Prompt Command</strong> above.
              </li>
              <li>
                Paste it directly into a new{" "}
                <strong>
                  {created.connection.client_type === "claude_code" ? "Claude Code" : "Antigravity"}
                </strong>{" "}
                prompt (just like FlowForge) and press Enter.
              </li>
              <li>
                Keep <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px]">npm run dev:backend</code> running, then ask Antigravity to verify the <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px]">qa-office</code> MCP connection or generate test cases / E2E tests.
              </li>
            </ol>
          </div>
        </div>
      )}

      {/* Example Prompts + Connected Machines Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Connected Machines ({connections.length})
          </h3>
          {connections.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
              No machines registered yet. Create one above to connect Antigravity.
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
                        <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {conn.client_type}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded ${
                            isRevoked
                              ? "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
                              : "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                          }`}
                        >
                          {isRevoked ? "Revoked" : "Active"}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                        Token: {conn.token_prefix} • Last seen:{" "}
                        {conn.last_seen_at
                          ? new Date(conn.last_seen_at).toLocaleString()
                          : "Never"}
                      </div>
                    </div>

                    <div className="flex items-center space-x-1.5">
                      {!isRevoked && (
                        <button
                          onClick={() => handleRevoke(conn.id)}
                          className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-semibold"
                        >
                          <ShieldOff className="w-3 h-3" />
                          <span>Revoke</span>
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(conn.id)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600"
                        title="Delete connection"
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

        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Available MCP Tools
          </h3>
          <ul className="space-y-1.5 text-[11px] font-mono text-slate-700 dark:text-slate-300">
            <li>• verify_connection</li>
            <li>• list_projects</li>
            <li>• get_project_context</li>
            <li>• generate_module_test_cases</li>
            <li>• save_test_cases</li>
            <li>• generate_e2e_tests</li>
            <li>• save_e2e_script</li>
          </ul>
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 text-[11px] text-slate-600 dark:text-slate-400">
            <div className="font-bold text-slate-800 dark:text-slate-200">
              Try prompting Antigravity:
            </div>
            <p className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800 italic">
              &ldquo;Use qa-office MCP to generate E2E Playwright tests for the entire project.&rdquo;
            </p>
            <p className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800 italic">
              &ldquo;Use qa-office MCP to create test cases for the Authentication module and save them to the table.&rdquo;
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
