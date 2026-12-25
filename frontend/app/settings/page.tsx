"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Database,
  ShieldAlert,
  Laptop,
  Activity,
  CheckCircle2,
  Save,
} from "lucide-react";
import {
  qaApi,
  type HealthResponse,
  type ProjectRecord,
  type UsageSummaryResponse,
} from "../../lib/api";
import AppHeader from "../../components/AppHeader";
import McpConnectionsPanel from "../../components/McpConnectionsPanel";

export default function WorkspaceSettingsPage() {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [usage, setUsage] = useState<UsageSummaryResponse | null>(null);
  const [dailyCap, setDailyCap] = useState<number>(1000000);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [p, h, u] = await Promise.all([
      qaApi.listProjects().catch(() => ({ projects: [] })),
      qaApi.health().catch(() => null),
      qaApi.getUsageSummary().catch(() => null),
    ]);
    setProjects(p.projects);
    setHealth(h);
    setUsage(u);
    if (u?.settings.global_daily_token_cap !== undefined) {
      setDailyCap(u.settings.global_daily_token_cap);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const handleToggleKillSwitch = async () => {
    if (!usage) return;
    setSaving(true);
    try {
      const next = !usage.settings.global_ai_paused;
      await qaApi.setKillSwitch({ global_ai_paused: next });
      await loadAll();
      notify(next ? "Global AI execution paused." : "Global AI execution resumed.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCap = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await qaApi.setKillSwitch({ global_daily_token_cap: dailyCap });
      await loadAll();
      notify("Global daily token cap updated.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-[#000000]">
      <AppHeader projects={projects} health={health} onProjectsChanged={loadAll} />

      <main className="flex-1 max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-5">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 mb-2 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Projects</span>
            </Link>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Workspace Settings
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Manage global AI guardrails, per-machine MCP connections, and PERN stack status.
            </p>
          </div>
        </div>

        {toast && (
          <div className="px-4 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* System Status & Global AI Guardrails */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-zinc-500" />
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Platform Status
              </h2>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-zinc-100 dark:border-zinc-800/80">
                <span className="text-zinc-500">Database</span>
                <span className="font-mono text-zinc-900 dark:text-zinc-100">
                  {health?.databaseConnected ? "PostgreSQL Online" : "Offline"}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-zinc-100 dark:border-zinc-800/80">
                <span className="text-zinc-500">Default Model</span>
                <span className="font-mono text-zinc-900 dark:text-zinc-100">
                  {health?.model || "—"}
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-zinc-500">Active Agents</span>
                <span className="font-mono text-zinc-900 dark:text-zinc-100">
                  {health?.activeAgentsCount ?? 0}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0a] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-zinc-500" />
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Global AI Guardrails
                </h2>
              </div>
              {usage && (
                <span className="text-[11px] font-mono text-zinc-500">
                  Today: {usage.today.totalTokens.toLocaleString()} tok
                </span>
              )}
            </div>

            <form onSubmit={handleSaveCap} className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                  Global Daily Token Cap
                </label>
                <input
                  type="number"
                  min={0}
                  value={dailyCap}
                  onChange={(e) => setDailyCap(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </form>

            {usage && (
              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-500">
                  Emergency pause for all AI agents
                </span>
                <button
                  type="button"
                  onClick={handleToggleKillSwitch}
                  disabled={saving}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                    usage.settings.global_ai_paused
                      ? "bg-rose-600 text-white border-rose-600"
                      : "bg-transparent border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>
                    {usage.settings.global_ai_paused ? "Resume All AI" : "Pause All AI"}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* MCP Connections */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Laptop className="w-4 h-4 text-zinc-500" />
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Per-Machine MCP Connections
            </h2>
          </div>
          <McpConnectionsPanel projects={projects} />
        </section>
      </main>
    </div>
  );
}
