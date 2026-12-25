"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bot,
  Plus,
  Save,
  RotateCcw,
  Trash2,
  CheckCircle2,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  X,
  RefreshCw,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
} from "lucide-react";
import {
  qaApi,
  type AgentStage,
  type DynamicAgent,
  type ModelDiscoveryResponse,
  type OrchestratorClientId,
  type OrchestratorClientProfile,
  type ThinkingEffort,
  type UsageSummaryResponse,
} from "../lib/api";

const THINKING_EFFORT_OPTIONS: { value: ThinkingEffort; label: string }[] = [
  { value: "low", label: "low effort" },
  { value: "medium", label: "medium effort" },
  { value: "high", label: "high effort" },
];

const ROLE_BADGE_CONFIG: Record<
  AgentStage,
  { tag: string; badgeClass: string }
> = {
  codebase_scan: {
    tag: "Scanner",
    badgeClass:
      "bg-purple-100 text-purple-700 dark:bg-purple-950/70 dark:text-purple-300",
  },
  test_planning: {
    tag: "Planner",
    badgeClass:
      "bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300",
  },
  test_automation: {
    tag: "Automation",
    badgeClass:
      "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300",
  },
  execution_review: {
    tag: "Tester",
    badgeClass:
      "bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300",
  },
  qa_reporting: {
    tag: "Reviewer",
    badgeClass:
      "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300",
  },
  custom: {
    tag: "Custom",
    badgeClass:
      "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
};

const FALLBACK_ORCHESTRATOR_CLIENTS: OrchestratorClientProfile[] = [
  {
    id: "antigravity",
    label: "Antigravity",
    available: true,
    details: "Antigravity MCP / CLI",
    notes: [
      "Routes each QA role to its assigned Antigravity model and thinking effort below.",
      "One Antigravity session orchestrates codebase scanning, test planning, Playwright generation, and review.",
      "Protected stages require human approval when enabled.",
    ],
    models: [
      { id: "gemini-neon", label: "Gemini Neon" },
      { id: "gemini-hydrogen", label: "Gemini Hydrogen" },
      { id: "gemini-carbon", label: "Gemini Carbon" },
      { id: "gemini-helium", label: "Gemini Helium" },
      { id: "gemini-3.1-pro", label: "Gemini 3.1 Pro" },
      { id: "gemini-3-flash", label: "Gemini 3 Flash" },
      { id: "claude-opus-4-6", label: "Opus" },
      { id: "claude-sonnet-4-6", label: "Sonnet" },
    ],
    roleDefaults: {
      codebase_scan: { model: "gemini-neon", thinking_effort: "medium" },
      test_planning: { model: "gemini-hydrogen", thinking_effort: "high" },
      test_automation: { model: "gemini-neon", thinking_effort: "high" },
      execution_review: { model: "gemini-carbon", thinking_effort: "medium" },
      qa_reporting: { model: "gemini-helium", thinking_effort: "low" },
      custom: { model: "gemini-neon", thinking_effort: "medium" },
    },
  },
  {
    id: "claude_code",
    label: "Claude Code",
    available: true,
    details: "Claude Code CLI",
    notes: [
      "One Claude Code session orchestrates each QA role with its configured Opus / Sonnet / Haiku model and effort.",
      "Protected stages require human review when enabled.",
    ],
    models: [
      { id: "claude-opus-4-6", label: "Opus" },
      { id: "claude-sonnet-4-6", label: "Sonnet" },
      { id: "claude-haiku-4-5", label: "Haiku" },
    ],
    roleDefaults: {
      codebase_scan: { model: "claude-sonnet-4-6", thinking_effort: "medium" },
      test_planning: { model: "claude-opus-4-6", thinking_effort: "high" },
      test_automation: { model: "claude-sonnet-4-6", thinking_effort: "medium" },
      execution_review: { model: "claude-sonnet-4-6", thinking_effort: "low" },
      qa_reporting: { model: "claude-opus-4-6", thinking_effort: "medium" },
      custom: { model: "claude-sonnet-4-6", thinking_effort: "medium" },
    },
  },
  {
    id: "codex_cli",
    label: "Codex CLI",
    available: true,
    details: "Codex CLI",
    notes: [
      "Routes each QA role through Codex CLI using the selected model and reasoning effort below.",
      "Protected stages require human review when enabled.",
    ],
    models: [
      { id: "gpt-5.4", label: "GPT-5.4" },
      { id: "gpt-5.3-codex", label: "GPT-5.3-Codex" },
      { id: "o3", label: "o3" },
      { id: "o4-mini", label: "o4-mini" },
      { id: "gpt-4.1", label: "GPT-4.1" },
    ],
    roleDefaults: {
      codebase_scan: { model: "gpt-5.3-codex", thinking_effort: "medium" },
      test_planning: { model: "o3", thinking_effort: "high" },
      test_automation: { model: "gpt-5.3-codex", thinking_effort: "high" },
      execution_review: { model: "o4-mini", thinking_effort: "low" },
      qa_reporting: { model: "gpt-5.4", thinking_effort: "medium" },
      custom: { model: "gpt-5.3-codex", thinking_effort: "medium" },
    },
  },
];

const STAGE_OPTIONS: { value: AgentStage; label: string }[] = [
  { value: "codebase_scan", label: "Step 2: Scan App" },
  { value: "test_planning", label: "Step 4: Create Test Cases" },
  { value: "test_automation", label: "Step 5: Build Automated Tests" },
  { value: "execution_review", label: "Step 7: Run & Check Failures" },
  { value: "qa_reporting", label: "Step 7: Final QA Report" },
  { value: "custom", label: "Custom Helper" },
];

interface AgentStudioProps {
  agents: DynamicAgent[];
  onAgentsChanged: () => Promise<void>;
}

export default function AgentStudio({ agents, onAgentsChanged }: AgentStudioProps) {
  const [selectedId, setSelectedId] = useState<string>(agents[0]?.id || "");
  const [saving, setSaving] = useState(false);
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [discovery, setDiscovery] = useState<ModelDiscoveryResponse | null>(null);
  const [orchestratorClient, setOrchestratorClient] =
    useState<OrchestratorClientId>("antigravity");
  const [switchingClient, setSwitchingClient] = useState(false);
  const [usageSummary, setUsageSummary] = useState<UsageSummaryResponse | null>(null);
  const [scanningModels, setScanningModels] = useState(false);

  const selectedAgent = agents.find((a) => a.id === selectedId) || agents[0] || null;

  // Core simple fields
  const [draftRole, setDraftRole] = useState(selectedAgent?.role || "");
  const [draftDescription, setDraftDescription] = useState(selectedAgent?.description || "");
  const [draftIsActive, setDraftIsActive] = useState(selectedAgent?.is_active ?? true);
  const [draftSystemInstruction, setDraftSystemInstruction] = useState(
    selectedAgent?.system_instruction || ""
  );
  const [draftModel, setDraftModel] = useState(selectedAgent?.model || "");
  const [draftThinkingEffort, setDraftThinkingEffort] = useState<ThinkingEffort>(
    selectedAgent?.thinking_effort || "medium"
  );
  const [draftRequireApproval, setDraftRequireApproval] = useState(
    selectedAgent?.require_human_approval ?? false
  );

  // Advanced fields (collapsed by default)
  const [draftTemp, setDraftTemp] = useState(selectedAgent?.temperature ?? 0.2);
  const [draftMaxOutputTokens, setDraftMaxOutputTokens] = useState(
    selectedAgent?.max_output_tokens ?? 4096
  );
  const [draftMaxInputChars, setDraftMaxInputChars] = useState(
    selectedAgent?.max_input_chars ?? 32000
  );
  const [draftMaxRetries, setDraftMaxRetries] = useState(selectedAgent?.max_retries ?? 2);
  const [draftTimeoutMs, setDraftTimeoutMs] = useState(selectedAgent?.timeout_ms ?? 45000);
  const [draftDailyBudget, setDraftDailyBudget] = useState(
    selectedAgent?.daily_token_budget ?? 200000
  );
  const [draftRequireReview, setDraftRequireReview] = useState(
    selectedAgent?.require_human_review ?? false
  );
  const [draftAllowAutoRepair, setDraftAllowAutoRepair] = useState(
    selectedAgent?.allow_auto_repair ?? true
  );
  const [draftStopOnFailure, setDraftStopOnFailure] = useState(
    selectedAgent?.stop_on_failure ?? false
  );

  // Extra rules
  const [newRuleTitle, setNewRuleTitle] = useState("");
  const [newRuleContent, setNewRuleContent] = useState("");

  // Create custom agent modal
  const [customName, setCustomName] = useState("");
  const [customRole, setCustomRole] = useState("");
  const [customStage, setCustomStage] = useState<AgentStage>("test_planning");
  const [customModel, setCustomModel] = useState("gemini-2.5-flash");
  const [customThinkingEffort, setCustomThinkingEffort] = useState<ThinkingEffort>("medium");
  const [customInstruction, setCustomInstruction] = useState("");

  const loadModels = useCallback(async (forceRefresh = false) => {
    setScanningModels(true);
    try {
      const res = await qaApi.discoverModels(forceRefresh);
      setDiscovery(res);
      if (res.activeOrchestratorClient) {
        setOrchestratorClient(res.activeOrchestratorClient);
      }
    } catch {
      // ignore
    } finally {
      setScanningModels(false);
    }
  }, []);

  const loadUsage = useCallback(async () => {
    try {
      const res = await qaApi.getUsageSummary();
      setUsageSummary(res);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadModels(false);
    loadUsage();
  }, [loadModels, loadUsage]);

  const syncDraftFromAgent = (agent: DynamicAgent) => {
    setDraftRole(agent.role || "");
    setDraftDescription(agent.description || "");
    setDraftIsActive(Boolean(agent.is_active));
    setDraftSystemInstruction(agent.system_instruction);
    setDraftModel(agent.model);
    setDraftThinkingEffort(agent.thinking_effort || "medium");
    setDraftRequireApproval(Boolean(agent.require_human_approval));
    setDraftTemp(agent.temperature);
    setDraftMaxOutputTokens(agent.max_output_tokens ?? 4096);
    setDraftMaxInputChars(agent.max_input_chars ?? 32000);
    setDraftMaxRetries(agent.max_retries ?? 2);
    setDraftTimeoutMs(agent.timeout_ms ?? 45000);
    setDraftDailyBudget(agent.daily_token_budget ?? 200000);
    setDraftRequireReview(Boolean(agent.require_human_review));
    setDraftAllowAutoRepair(agent.allow_auto_repair ?? true);
    setDraftStopOnFailure(Boolean(agent.stop_on_failure));
  };

  const selectAgent = (agent: DynamicAgent) => {
    setSelectedId(agent.id);
    syncDraftFromAgent(agent);
  };

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const handleSave = async () => {
    if (!selectedAgent) return;
    setSaving(true);
    try {
      await qaApi.updateAgent(selectedAgent.id, {
        role: draftRole,
        description: draftDescription,
        is_active: draftIsActive,
        system_instruction: draftSystemInstruction,
        model: draftModel,
        thinking_effort: draftThinkingEffort,
        temperature: draftTemp,
        max_output_tokens: draftMaxOutputTokens,
        max_input_chars: draftMaxInputChars,
        max_retries: draftMaxRetries,
        timeout_ms: draftTimeoutMs,
        daily_token_budget: draftDailyBudget,
        require_human_review: draftRequireReview,
        require_human_approval: draftRequireApproval,
        allow_auto_repair: draftAllowAutoRepair,
        stop_on_failure: draftStopOnFailure,
      });
      await onAgentsChanged();
      notify(`Saved settings for ${selectedAgent.name}`);
    } catch (err) {
      notify(`Error: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSwitchOrchestratorClient = async (nextClient: OrchestratorClientId) => {
    setOrchestratorClient(nextClient);
    setSwitchingClient(true);
    try {
      const res = await qaApi.setOrchestratorClient(nextClient, true);
      await onAgentsChanged();
      if (selectedAgent) {
        const updatedSelected = res.agents.find((a) => a.id === selectedAgent.id);
        if (updatedSelected) {
          setDraftModel(updatedSelected.model);
          setDraftThinkingEffort(updatedSelected.thinking_effort || "medium");
        }
      }
      const nextProfile = orchestratorClients.find((c) => c.id === nextClient);
      notify(`Switched orchestrator client to ${nextProfile?.label || nextClient}`);
    } catch (err) {
      notify(`Error: ${(err as Error).message}`);
    } finally {
      setSwitchingClient(false);
    }
  };

  const handleQuickUpdateAgent = async (
    agent: DynamicAgent,
    patch: { model?: string; thinking_effort?: ThinkingEffort; is_active?: boolean }
  ) => {
    setSavingRowId(agent.id);
    try {
      const { agent: updated } = await qaApi.updateAgent(agent.id, patch);
      if (selectedAgent?.id === agent.id) {
        if (patch.model !== undefined) setDraftModel(updated.model);
        if (patch.thinking_effort !== undefined) {
          setDraftThinkingEffort(updated.thinking_effort);
        }
        if (patch.is_active !== undefined) {
          setDraftIsActive(updated.is_active);
        }
      }
      await onAgentsChanged();
      notify(
        patch.is_active !== undefined
          ? `${updated.name} ${updated.is_active ? "enabled" : "disabled"}`
          : `Updated ${agent.name}: ${updated.model} (${updated.thinking_effort} effort)`
      );
    } catch (err) {
      notify(`Error: ${(err as Error).message}`);
    } finally {
      setSavingRowId(null);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgent || !newRuleTitle.trim() || !newRuleContent.trim()) return;
    setSaving(true);
    try {
      await qaApi.addInstructionRule(selectedAgent.id, {
        title: newRuleTitle,
        content: newRuleContent,
        enabled: true,
      });
      setNewRuleTitle("");
      setNewRuleContent("");
      await onAgentsChanged();
      notify("Added rule");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRule = async (ruleId: string, enabled: boolean) => {
    if (!selectedAgent) return;
    await qaApi.updateInstructionRule(selectedAgent.id, ruleId, { enabled });
    await onAgentsChanged();
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (!selectedAgent) return;
    await qaApi.deleteInstructionRule(selectedAgent.id, ruleId);
    await onAgentsChanged();
  };

  const handleResetAgent = async () => {
    if (!selectedAgent) return;
    setSaving(true);
    try {
      const { agent } = await qaApi.resetAgent(selectedAgent.id);
      syncDraftFromAgent(agent);
      await onAgentsChanged();
      notify(`Reset ${selectedAgent.name} to default`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleKillSwitch = async () => {
    if (!usageSummary) return;
    setSaving(true);
    try {
      const next = !usageSummary.settings.global_ai_paused;
      await qaApi.setKillSwitch({ global_ai_paused: next });
      await loadUsage();
      notify(next ? "All AI calls paused" : "AI calls resumed");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustomAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || !customInstruction.trim()) return;
    setSaving(true);
    try {
      const { agent } = await qaApi.createAgent({
        name: customName,
        role: customRole || "Custom QA Helper",
        stage: customStage,
        description: "Custom QA instructions",
        system_instruction: customInstruction,
        model: customModel || discovery?.recommendedModel || undefined,
        thinking_effort: customThinkingEffort,
      });
      await onAgentsChanged();
      selectAgent(agent);
      setShowCreateModal(false);
      setCustomName("");
      setCustomRole("");
      setCustomInstruction("");
      notify(`Created "${agent.name}"`);
    } finally {
      setSaving(false);
    }
  };

  const orchestratorClients =
    discovery?.orchestratorClients && discovery.orchestratorClients.length > 0
      ? discovery.orchestratorClients
      : FALLBACK_ORCHESTRATOR_CLIENTS;
  const activeClientProfile =
    orchestratorClients.find((c) => c.id === orchestratorClient) ||
    orchestratorClients[0];
  const selectableModels = activeClientProfile?.models || [];
  const isDraftModelDetected =
    selectableModels.length === 0 || selectableModels.some((m) => m.id === draftModel);

  return (
    <div className="space-y-5 dark:[&_input]:bg-slate-800 dark:[&_input]:border-slate-700 dark:[&_input]:text-slate-100 dark:[&_textarea]:bg-slate-800 dark:[&_textarea]:border-slate-700 dark:[&_textarea]:text-slate-100 dark:[&_select]:bg-slate-800 dark:[&_select]:border-slate-700 dark:[&_select]:text-slate-100">
      {/* Simple Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div>
          <div className="flex items-center space-x-2">
            <Sparkles className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              AI Helpers &amp; Instructions
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Pick an AI helper below to change its instructions, choose its AI model, or pause for your approval.
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition"
        >
          <Plus className="w-4 h-4" />
          <span>New Helper</span>
        </button>
      </div>

      {toast && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium flex items-center justify-between">
          <span className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{toast}</span>
          </span>
          <button onClick={() => setToast(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Orchestrator Client & Per-Role Model + Effort Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="orchestrator-client-select"
              className="text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              Orchestrator client
            </label>
            <button
              type="button"
              onClick={() => loadModels(true)}
              disabled={scanningModels}
              className="inline-flex items-center space-x-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition"
            >
              <RefreshCw className={`w-3 h-3 ${scanningModels ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>

          <select
            id="orchestrator-client-select"
            value={orchestratorClient}
            disabled={switchingClient}
            onChange={(e) =>
              handleSwitchOrchestratorClient(e.target.value as OrchestratorClientId)
            }
            className="w-full px-3.5 py-2.5 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:opacity-60"
          >
            {orchestratorClients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.label}
              </option>
            ))}
          </select>

          {activeClientProfile && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
              <ul className="list-disc pl-4 space-y-1">
                {activeClientProfile.notes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="space-y-2 pt-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Per Role
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden bg-white dark:bg-slate-900">
            {agents.map((agent) => {
              const roleBadge = ROLE_BADGE_CONFIG[agent.stage] || ROLE_BADGE_CONFIG.custom;
              const roleDefault = activeClientProfile?.roleDefaults[agent.stage];
              const isUsingDefault =
                roleDefault &&
                agent.model === roleDefault.model &&
                (agent.thinking_effort || "medium") === roleDefault.thinking_effort;
              const hasAgentModel = selectableModels.some((m) => m.id === agent.model);
              const isRowSaving = savingRowId === agent.id || switchingClient;

              return (
                <div
                  key={agent.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition"
                >
                  <button
                    type="button"
                    onClick={() => selectAgent(agent)}
                    className="flex items-center space-x-2.5 text-left min-w-0 flex-1"
                  >
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-md shrink-0 ${roleBadge.badgeClass}`}
                    >
                      {roleBadge.tag}
                    </span>
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                      {agent.name}
                    </span>
                    {isUsingDefault && (
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 hidden sm:inline">
                        default
                      </span>
                    )}
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Model for ${agent.name}`}
                      value={agent.model}
                      disabled={isRowSaving}
                      onChange={(e) => handleQuickUpdateAgent(agent, { model: e.target.value })}
                      className="px-4 py-1.5 text-xs font-medium rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 min-w-[165px] cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:opacity-60"
                    >
                      {!hasAgentModel && (
                        <option value={agent.model}>{agent.model}</option>
                      )}
                      {selectableModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label={`Thinking effort for ${agent.name}`}
                      value={agent.thinking_effort || "medium"}
                      disabled={isRowSaving}
                      onChange={(e) =>
                        handleQuickUpdateAgent(agent, {
                          thinking_effort: e.target.value as ThinkingEffort,
                        })
                      }
                      className="px-4 py-1.5 text-xs font-medium rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 min-w-[145px] cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:opacity-60"
                    >
                      {THINKING_EFFORT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={isRowSaving}
                      onClick={() =>
                        handleQuickUpdateAgent(agent, { is_active: !agent.is_active })
                      }
                      title={agent.is_active ? "Disable agent" : "Enable agent"}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium border transition ${
                        agent.is_active
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                          : "bg-zinc-100 dark:bg-zinc-900 text-zinc-500 border-zinc-200 dark:border-zinc-800"
                      }`}
                    >
                      {agent.is_active ? (
                        <ToggleRight className="w-3.5 h-3.5" />
                      ) : (
                        <ToggleLeft className="w-3.5 h-3.5" />
                      )}
                      <span>{agent.is_active ? "Enabled" : "Disabled"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Helper List */}
        <div className="lg:col-span-4 space-y-2.5">
          {agents.map((agent) => {
            const isSelected = selectedAgent?.id === agent.id;
            const rulesCount = agent.additional_instructions.filter((r) => r.enabled).length;
            return (
              <div
                key={agent.id}
                onClick={() => selectAgent(agent)}
                className={`p-4 rounded-xl border cursor-pointer transition ${
                  isSelected
                    ? "bg-blue-50/70 dark:bg-blue-950/40 border-blue-500 shadow-xs"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <Bot
                      className={`w-4 h-4 ${
                        isSelected ? "text-blue-600 dark:text-blue-400" : "text-slate-500"
                      }`}
                    />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {agent.name}
                    </h3>
                  </div>
                  {agent.require_human_approval && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                      Approval On
                    </span>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{STAGE_OPTIONS.find((s) => s.value === agent.stage)?.label || agent.stage}</span>
                  {rulesCount > 0 && (
                    <span className="font-semibold text-blue-600 dark:text-blue-400">
                      +{rulesCount} rule{rulesCount === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Simple Editor */}
        {selectedAgent ? (
          <div className="lg:col-span-8 space-y-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {selectedAgent.name}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    {selectedAgent.description}
                  </p>
                </div>

                <button
                  onClick={handleResetAgent}
                  disabled={saving}
                  className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Default</span>
                </button>
              </div>

              {/* Model Mismatch Notice */}
              {!isDraftModelDetected && activeClientProfile?.models[0] && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      <strong>{draftModel}</strong> is not in{" "}
                      <strong>{activeClientProfile.label}</strong>&apos;s model list.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftModel(
                        activeClientProfile.roleDefaults[selectedAgent.stage]?.model ||
                          activeClientProfile.models[0].id
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px]"
                  >
                    Use{" "}
                    {activeClientProfile.models.find(
                      (m) =>
                        m.id ===
                        (activeClientProfile.roleDefaults[selectedAgent.stage]?.model ||
                          activeClientProfile.models[0].id)
                    )?.label || activeClientProfile.models[0].label}
                  </button>
                </div>
              )}

              {/* Model & Thinking Effort Pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      AI Model
                    </label>
                    <button
                      type="button"
                      onClick={() => loadModels(true)}
                      disabled={scanningModels}
                      className="inline-flex items-center space-x-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <RefreshCw className={`w-3 h-3 ${scanningModels ? "animate-spin" : ""}`} />
                      <span>Refresh</span>
                    </button>
                  </div>
                  <select
                    value={draftModel}
                    onChange={(e) => setDraftModel(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-full"
                  >
                    {!isDraftModelDetected && (
                      <option value={draftModel}>{draftModel} (Custom)</option>
                    )}
                    {selectableModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Thinking Effort
                  </label>
                  <select
                    value={draftThinkingEffort}
                    onChange={(e) => setDraftThinkingEffort(e.target.value as ThinkingEffort)}
                    className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-full"
                  >
                    {THINKING_EFFORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Responsibilities (Role & Description) + Active Toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Role / Responsibility
                  </label>
                  <input
                    type="text"
                    value={draftRole}
                    onChange={(e) => setDraftRole(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex items-end">
                  <label className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 cursor-pointer text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Agent Enabled
                    </span>
                    <input
                      type="checkbox"
                      checked={draftIsActive}
                      onChange={(e) => setDraftIsActive(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              {/* Simple Main Instruction Box */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Instructions
                </label>
                <textarea
                  rows={4}
                  value={draftSystemInstruction}
                  onChange={(e) => setDraftSystemInstruction(e.target.value)}
                  className="w-full p-3 text-xs leading-relaxed border border-slate-300 rounded-xl"
                />
              </div>

              {/* Simple Human Approval Toggle */}
              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 cursor-pointer text-xs">
                <div>
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    Ask for my approval before continuing
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pauses the workflow after this step so you can review and click Approve.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draftRequireApproval}
                  onChange={(e) => setDraftRequireApproval(e.target.checked)}
                  className="w-4 h-4 accent-blue-600"
                />
              </label>

              {/* Collapsible Advanced Safety & Limits */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                >
                  {showAdvanced ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  <span>Advanced Safety, Token Limits &amp; Kill-Switch</span>
                </button>

                {showAdvanced && (
                  <div className="mt-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-4 text-xs">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Max Output Tokens
                        </label>
                        <input
                          type="number"
                          min={256}
                          max={65536}
                          value={draftMaxOutputTokens}
                          onChange={(e) => setDraftMaxOutputTokens(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Daily Token Limit
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={draftDailyBudget}
                          onChange={(e) => setDraftDailyBudget(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Max Retries (0–5)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={5}
                          value={draftMaxRetries}
                          onChange={(e) => setDraftMaxRetries(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Max Input Chars
                        </label>
                        <input
                          type="number"
                          min={2000}
                          max={200000}
                          value={draftMaxInputChars}
                          onChange={(e) => setDraftMaxInputChars(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Timeout (ms)
                        </label>
                        <input
                          type="number"
                          min={5000}
                          max={180000}
                          value={draftTimeoutMs}
                          onChange={(e) => setDraftTimeoutMs(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Creativity ({draftTemp})
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.1}
                          value={draftTemp}
                          onChange={(e) => setDraftTemp(Number(e.target.value))}
                          className="w-full accent-blue-600 mt-2"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-4 pt-1">
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draftRequireReview}
                          onChange={(e) => setDraftRequireReview(e.target.checked)}
                          className="accent-blue-600"
                        />
                        <span>Queue for Human Review</span>
                      </label>
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draftAllowAutoRepair}
                          onChange={(e) => setDraftAllowAutoRepair(e.target.checked)}
                          className="accent-blue-600"
                        />
                        <span>Auto-repair broken tests</span>
                      </label>
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draftStopOnFailure}
                          onChange={(e) => setDraftStopOnFailure(e.target.checked)}
                          className="accent-blue-600"
                        />
                        <span>Stop on first failure</span>
                      </label>
                    </div>

                    {usageSummary && (
                      <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-600 dark:text-slate-400">
                          Today&apos;s usage: <strong>{usageSummary.today.totalTokens.toLocaleString()}</strong> tokens
                          (${usageSummary.today.estimatedUsd.toFixed(4)})
                        </span>
                        <button
                          type="button"
                          onClick={handleToggleKillSwitch}
                          disabled={saving}
                          className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            usageSummary.settings.global_ai_paused
                              ? "bg-rose-600 text-white border-rose-600"
                              : "bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800"
                          }`}
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>
                            {usageSummary.settings.global_ai_paused
                              ? "Resume All AI"
                              : "Pause All AI (Kill-Switch)"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? "Saving..." : "Save Changes"}</span>
                </button>
              </div>
            </div>

            {/* Extra Rules Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Extra Rules for {selectedAgent.name}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Add specific reminders this helper should always follow.
                </p>
              </div>

              {selectedAgent.additional_instructions.length > 0 && (
                <div className="space-y-2">
                  {selectedAgent.additional_instructions.map((rule) => (
                    <div
                      key={rule.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900 dark:text-slate-100">{rule.title}</div>
                        <p className="text-slate-600 dark:text-slate-300 mt-0.5">{rule.content}</p>
                      </div>
                      <div className="flex items-center space-x-1 shrink-0">
                        <button
                          onClick={() => handleToggleRule(rule.id, !rule.enabled)}
                          className="p-1 text-slate-500"
                        >
                          {rule.enabled ? (
                            <ToggleRight className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <ToggleLeft className="w-4 h-4 text-slate-400" />
                          )}
                        </button>
                        <button
                          onClick={() => handleDeleteRule(rule.id)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleAddRule} className="space-y-2.5">
                <input
                  type="text"
                  value={newRuleTitle}
                  onChange={(e) => setNewRuleTitle(e.target.value)}
                  placeholder="Rule name (e.g., Always check mobile layout)"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  required
                />
                <textarea
                  rows={2}
                  value={newRuleContent}
                  onChange={(e) => setNewRuleContent(e.target.value)}
                  placeholder="What should the AI do?"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  required
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center space-x-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Rule</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : null}
      </div>

      {/* Create Custom Helper Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateCustomAgent}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                Create Custom AI Helper
              </h3>
              <button type="button" onClick={() => setShowCreateModal(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="p-6 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold mb-1">Name</label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g., Accessibility Checker"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Role</label>
                  <input
                    type="text"
                    value={customRole}
                    onChange={(e) => setCustomRole(e.target.value)}
                    placeholder="e.g., QA Specialist"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Runs During</label>
                  <select
                    value={customStage}
                    onChange={(e) => setCustomStage(e.target.value as AgentStage)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    {STAGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">AI Model</label>
                  <select
                    value={customModel}
                    onChange={(e) => setCustomModel(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-full"
                  >
                    {selectableModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Thinking Effort</label>
                  <select
                    value={customThinkingEffort}
                    onChange={(e) => setCustomThinkingEffort(e.target.value as ThinkingEffort)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-full"
                  >
                    {THINKING_EFFORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Instructions</label>
                <textarea
                  rows={4}
                  value={customInstruction}
                  onChange={(e) => setCustomInstruction(e.target.value)}
                  placeholder="Tell this helper what to look for..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  required
                />
              </div>
            </div>
            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                Create Helper
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
