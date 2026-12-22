"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bot,
  Plus,
  Save,
  RotateCcw,
  Trash2,
  History,
  CheckCircle2,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Sliders,
  X,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Cpu,
} from "lucide-react";
import {
  qaApi,
  type AgentStage,
  type DynamicAgent,
  type ModelDiscoveryResponse,
  type UsageSummaryResponse,
} from "../lib/api";

const STAGE_OPTIONS: { value: AgentStage; label: string }[] = [
  { value: "codebase_scan", label: "Step 2: Codebase Scan" },
  { value: "test_planning", label: "Step 4: Test Planning" },
  { value: "test_automation", label: "Step 5: E2E Automation" },
  { value: "execution_review", label: "Step 7a: Execution & Investigation" },
  { value: "qa_reporting", label: "Step 7b: QA Review & Reporting" },
  { value: "custom", label: "Custom Auxiliary Stage" },
];

interface AgentStudioProps {
  agents: DynamicAgent[];
  onAgentsChanged: () => Promise<void>;
}

export default function AgentStudio({ agents, onAgentsChanged }: AgentStudioProps) {
  const [selectedId, setSelectedId] = useState<string>(agents[0]?.id || "");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Live model discovery + Global Token & Kill-Switch Dashboard
  const [discovery, setDiscovery] = useState<ModelDiscoveryResponse | null>(null);
  const [usageSummary, setUsageSummary] = useState<UsageSummaryResponse | null>(null);
  const [scanningModels, setScanningModels] = useState(false);

  const selectedAgent = agents.find((a) => a.id === selectedId) || agents[0] || null;

  // Editable agent config state
  const [draftSystemInstruction, setDraftSystemInstruction] = useState(
    selectedAgent?.system_instruction || ""
  );
  const [draftRevisionNote, setDraftRevisionNote] = useState("");
  const [draftModel, setDraftModel] = useState(selectedAgent?.model || "");
  const [draftTemp, setDraftTemp] = useState(selectedAgent?.temperature ?? 0.2);

  // Guardrails & Token Burn Protection state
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

  // Human-in-the-Loop & Safety options
  const [draftRequireReview, setDraftRequireReview] = useState(
    selectedAgent?.require_human_review ?? false
  );
  const [draftRequireApproval, setDraftRequireApproval] = useState(
    selectedAgent?.require_human_approval ?? false
  );
  const [draftAllowAutoRepair, setDraftAllowAutoRepair] = useState(
    selectedAgent?.allow_auto_repair ?? true
  );
  const [draftStopOnFailure, setDraftStopOnFailure] = useState(
    selectedAgent?.stop_on_failure ?? false
  );

  // New additional instruction rule state
  const [newRuleTitle, setNewRuleTitle] = useState("");
  const [newRuleContent, setNewRuleContent] = useState("");

  // Create custom agent modal state
  const [customName, setCustomName] = useState("");
  const [customRole, setCustomRole] = useState("");
  const [customStage, setCustomStage] = useState<AgentStage>("test_planning");
  const [customDescription, setCustomDescription] = useState("");
  const [customInstruction, setCustomInstruction] = useState("");

  const loadModels = useCallback(async (forceRefresh = false) => {
    setScanningModels(true);
    try {
      const res = await qaApi.discoverModels(forceRefresh);
      setDiscovery(res);
    } catch {
      // ignore if backend offline
    } finally {
      setScanningModels(false);
    }
  }, []);

  const loadUsage = useCallback(async () => {
    try {
      const res = await qaApi.getUsageSummary();
      setUsageSummary(res);
    } catch {
      // ignore if backend offline
    }
  }, []);

  useEffect(() => {
    loadModels(false);
    loadUsage();
  }, [loadModels, loadUsage]);

  const handleToggleKillSwitch = async () => {
    if (!usageSummary) return;
    setSaving(true);
    try {
      const next = !usageSummary.settings.global_ai_paused;
      await qaApi.setKillSwitch({ global_ai_paused: next });
      await loadUsage();
      notify(next ? "Global AI Kill-Switch ENABLED — all LLM calls paused" : "Global AI resumed");
    } finally {
      setSaving(false);
    }
  };

  const syncDraftFromAgent = (agent: DynamicAgent) => {
    setDraftSystemInstruction(agent.system_instruction);
    setDraftModel(agent.model);
    setDraftTemp(agent.temperature);
    setDraftMaxOutputTokens(agent.max_output_tokens ?? 4096);
    setDraftMaxInputChars(agent.max_input_chars ?? 32000);
    setDraftMaxRetries(agent.max_retries ?? 2);
    setDraftTimeoutMs(agent.timeout_ms ?? 45000);
    setDraftDailyBudget(agent.daily_token_budget ?? 200000);
    setDraftRequireReview(Boolean(agent.require_human_review));
    setDraftRequireApproval(Boolean(agent.require_human_approval));
    setDraftAllowAutoRepair(agent.allow_auto_repair ?? true);
    setDraftStopOnFailure(Boolean(agent.stop_on_failure));
    setDraftRevisionNote("");
  };

  const selectAgent = (agent: DynamicAgent) => {
    setSelectedId(agent.id);
    syncDraftFromAgent(agent);
    setShowHistory(false);
  };

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleSaveAgentSettings = async () => {
    if (!selectedAgent) return;
    setSaving(true);
    try {
      await qaApi.updateAgent(selectedAgent.id, {
        system_instruction: draftSystemInstruction,
        model: draftModel,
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
        revision_note: draftRevisionNote.trim() || "Updated instructions, model, and guardrails",
      });
      await onAgentsChanged();
      setDraftRevisionNote("");
      notify(`Saved configuration & guardrails for ${selectedAgent.name}`);
    } catch (err) {
      notify(`Error: ${(err as Error).message}`);
    } finally {
      setSaving(false);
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
      notify("Added new instruction directive to agent");
    } catch (err) {
      notify(`Error: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRule = async (ruleId: string, enabled: boolean) => {
    if (!selectedAgent) return;
    setSaving(true);
    try {
      await qaApi.updateInstructionRule(selectedAgent.id, ruleId, { enabled });
      await onAgentsChanged();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (!selectedAgent) return;
    setSaving(true);
    try {
      await qaApi.deleteInstructionRule(selectedAgent.id, ruleId);
      await onAgentsChanged();
      notify("Removed instruction rule");
    } finally {
      setSaving(false);
    }
  };

  const handleResetAgent = async () => {
    if (!selectedAgent) return;
    setSaving(true);
    try {
      const { agent } = await qaApi.resetAgent(selectedAgent.id);
      syncDraftFromAgent(agent);
      await onAgentsChanged();
      notify(`Reset ${selectedAgent.name} to default instructions`);
    } finally {
      setSaving(false);
    }
  };

  const handleResetUsage = async () => {
    if (!selectedAgent) return;
    setSaving(true);
    try {
      await qaApi.resetAgentUsage(selectedAgent.id);
      await onAgentsChanged();
      notify(`Reset today's token counter for ${selectedAgent.name}`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAgentActive = async (agent: DynamicAgent) => {
    setSaving(true);
    try {
      await qaApi.updateAgent(agent.id, { is_active: !agent.is_active });
      await onAgentsChanged();
      notify(`${agent.name} ${!agent.is_active ? "activated" : "paused"}`);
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
        role: customRole || "Custom QA Specialist",
        stage: customStage,
        description: customDescription || "User-defined dynamic QA agent",
        system_instruction: customInstruction,
        model: discovery?.recommendedModel || undefined,
      });
      await onAgentsChanged();
      selectAgent(agent);
      setShowCreateModal(false);
      setCustomName("");
      setCustomRole("");
      setCustomDescription("");
      setCustomInstruction("");
      notify(`Created custom agent "${agent.name}"`);
    } catch (err) {
      notify(`Error: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCustomAgent = async (agent: DynamicAgent) => {
    if (!agent.is_custom) return;
    setSaving(true);
    try {
      await qaApi.deleteCustomAgent(agent.id);
      await onAgentsChanged();
      setSelectedId(agents[0]?.id || "");
      notify(`Deleted custom agent "${agent.name}"`);
    } finally {
      setSaving(false);
    }
  };

  const detectedModels = discovery?.models || [];
  const isDraftModelDetected =
    detectedModels.length === 0 || detectedModels.some((m) => m.id === draftModel);
  const usedToday = selectedAgent?.tokens_used_today ?? 0;
  const budgetPct =
    draftDailyBudget > 0 ? Math.min(100, Math.round((usedToday / draftDailyBudget) * 100)) : 0;

  return (
    <div className="space-y-5 dark:[&_input]:bg-slate-800 dark:[&_input]:border-slate-700 dark:[&_input]:text-slate-100 dark:[&_textarea]:bg-slate-800 dark:[&_textarea]:border-slate-700 dark:[&_textarea]:text-slate-100 dark:[&_select]:bg-slate-800 dark:[&_select]:border-slate-700 dark:[&_select]:text-slate-100">
      {/* Header Banner + Machine Runtime Detection */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <Sparkles className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Dynamic AI Agent Studio
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                PostgreSQL Persisted
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Configure real models detected on this computer, enforce token-burn guardrails, set human approval gates, and customize agent instructions.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => loadModels(true)}
              disabled={scanningModels}
              className="inline-flex items-center space-x-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanningModels ? "animate-spin" : ""}`} />
              <span>{scanningModels ? "Scanning..." : "Detect Models"}</span>
            </button>
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition"
            >
              <Plus className="w-4 h-4" />
              <span>New Custom Agent</span>
            </button>
          </div>
        </div>

        {/* Detected Runtimes Strip */}
        {discovery && (
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-bold text-slate-500 dark:text-slate-400 flex items-center space-x-1">
              <Cpu className="w-3.5 h-3.5" />
              <span>Detected on this machine:</span>
            </span>
            {discovery.runtimes.map((rt) => (
              <span
                key={rt.name}
                title={rt.details}
                className={`px-2 py-0.5 rounded-full border font-medium ${
                  rt.available
                    ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                }`}
              >
                {rt.name}: {rt.available ? rt.details : "Unavailable"}
              </span>
            ))}
          </div>
        )}

        {/* Global Token & Cost Dashboard + Emergency Kill-Switch */}
        {usageSummary && (
          <div
            className={`pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs ${
              usageSummary.settings.global_ai_paused
                ? "text-rose-700 dark:text-rose-300"
                : "text-slate-700 dark:text-slate-300"
            }`}
          >
            <div className="flex flex-wrap items-center gap-4">
              <span>
                <strong>Today:</strong> {usageSummary.today.totalTokens.toLocaleString()} tokens ($
                {usageSummary.today.estimatedUsd.toFixed(4)}) • {usageSummary.today.calls} calls
              </span>
              <span>
                <strong>7-Day Total:</strong> {usageSummary.last7Days.totalTokens.toLocaleString()}{" "}
                tokens (${usageSummary.last7Days.estimatedUsd.toFixed(4)})
              </span>
              <span>
                <strong>Global Daily Cap:</strong>{" "}
                {usageSummary.settings.global_daily_token_cap.toLocaleString()}
              </span>
            </div>

            <button
              type="button"
              onClick={handleToggleKillSwitch}
              disabled={saving}
              className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                usageSummary.settings.global_ai_paused
                  ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-600"
                  : "bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800"
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>
                {usageSummary.settings.global_ai_paused
                  ? "AI PAUSED (Click to Resume)"
                  : "Emergency Kill-Switch"}
              </span>
            </button>
          </div>
        )}
      </div>

      {toast && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium flex items-center justify-between">
          <span className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{toast}</span>
          </span>
          <button onClick={() => setToast(null)} className="text-emerald-600 hover:text-emerald-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Agent List */}
        <div className="lg:col-span-4 space-y-2.5">
          {agents.map((agent) => {
            const isSelected = selectedAgent?.id === agent.id;
            const enabledRulesCount = agent.additional_instructions.filter((r) => r.enabled).length;
            const agentModelInvalid =
              detectedModels.length > 0 && !detectedModels.some((m) => m.id === agent.model);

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
                <div className="flex items-start justify-between gap-2">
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
                  <div className="flex items-center space-x-1">
                    {agent.require_human_approval && (
                      <span
                        title="Requires Human Approval"
                        className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300"
                      >
                        HITL
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded ${
                        agent.is_active
                          ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                          : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {agent.is_active ? "Active" : "Paused"}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{agent.role}</p>
                <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-700 dark:text-slate-300">
                    {STAGE_OPTIONS.find((s) => s.value === agent.stage)?.label || agent.stage}
                  </span>
                  <span className="font-semibold text-blue-700 dark:text-blue-400">
                    +{enabledRulesCount} rule{enabledRulesCount === 1 ? "" : "s"}
                  </span>
                </div>
                {agentModelInvalid && (
                  <div className="mt-2 text-[10px] font-semibold text-amber-700 dark:text-amber-300 flex items-center space-x-1">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span className="truncate">Model &ldquo;{agent.model}&rdquo; not detected</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Right Editor */}
        {selectedAgent ? (
          <div className="lg:col-span-8 space-y-5">
            {/* Base Config, Model Selector, Guardrails & HITL Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {selectedAgent.name}
                    </h3>
                    <span className="text-xs text-slate-400 font-mono">({selectedAgent.slug})</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    {selectedAgent.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => handleToggleAgentActive(selectedAgent)}
                    disabled={saving}
                    className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    {selectedAgent.is_active ? (
                      <ToggleRight className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <ToggleLeft className="w-4 h-4 text-slate-400" />
                    )}
                    <span>{selectedAgent.is_active ? "Active" : "Paused"}</span>
                  </button>

                  <button
                    onClick={() => setShowHistory((h) => !h)}
                    className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>History ({selectedAgent.instruction_history.length})</span>
                  </button>

                  <button
                    onClick={handleResetAgent}
                    disabled={saving}
                    className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 text-amber-800 dark:text-amber-300"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>

                  {selectedAgent.is_custom && (
                    <button
                      onClick={() => handleDeleteCustomAgent(selectedAgent)}
                      disabled={saving}
                      className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Invalid Model Warning */}
              {!isDraftModelDetected && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Model <code className="font-mono font-bold">{draftModel}</code> is not available on this machine. Select a verified model below.
                    </span>
                  </div>
                  {discovery?.recommendedModel && (
                    <button
                      type="button"
                      onClick={() => setDraftModel(discovery.recommendedModel!)}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px]"
                    >
                      Switch to {discovery.recommendedModel}
                    </button>
                  )}
                </div>
              )}

              {/* Detected AI Model Dropdown + Temperature */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center space-x-1">
                    <Sliders className="w-3.5 h-3.5 text-slate-400" />
                    <span>AI Model (Detected on Machine)</span>
                  </label>
                  {detectedModels.length > 0 ? (
                    <select
                      value={draftModel}
                      onChange={(e) => setDraftModel(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    >
                      {!isDraftModelDetected && (
                        <option value={draftModel}>⚠ {draftModel} (Not detected)</option>
                      )}
                      {detectedModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={draftModel}
                      onChange={(e) => setDraftModel(e.target.value)}
                      placeholder="Configure GEMINI_API_KEY or Ollama to auto-detect"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Temperature ({draftTemp})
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

              {/* Runaway Agent & Token Burn Protection */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                    <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>Runaway Protection &amp; Token Limits</span>
                  </div>
                  <div className="flex items-center space-x-2 text-[11px]">
                    <span className="font-mono text-slate-600 dark:text-slate-300">
                      Used today: <strong>{usedToday.toLocaleString()}</strong> /{" "}
                      {draftDailyBudget.toLocaleString()} tokens ({budgetPct}%)
                    </span>
                    <button
                      type="button"
                      onClick={handleResetUsage}
                      disabled={saving}
                      className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[10px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      budgetPct >= 90
                        ? "bg-rose-500"
                        : budgetPct >= 70
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                    }`}
                    style={{ width: `${budgetPct}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Max Output Tokens
                    </label>
                    <input
                      type="number"
                      min={256}
                      max={65536}
                      step={256}
                      value={draftMaxOutputTokens}
                      onChange={(e) => setDraftMaxOutputTokens(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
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
                      step={2000}
                      value={draftMaxInputChars}
                      onChange={(e) => setDraftMaxInputChars(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Daily Token Budget
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10000000}
                      step={10000}
                      value={draftDailyBudget}
                      onChange={(e) => setDraftDailyBudget(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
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
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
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
                      step={5000}
                      value={draftTimeoutMs}
                      onChange={(e) => setDraftTimeoutMs(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Human-in-the-Loop & Execution Options */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
                <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Human-in-the-Loop &amp; Safety Options</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <label className="flex items-start space-x-2.5 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftRequireApproval}
                      onChange={(e) => setDraftRequireApproval(e.target.checked)}
                      className="mt-0.5 accent-blue-600"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        Require Human Approval
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Pause full pipeline after this stage until a human approves.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start space-x-2.5 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftRequireReview}
                      onChange={(e) => setDraftRequireReview(e.target.checked)}
                      className="mt-0.5 accent-blue-600"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        Require Human Review
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Queue output for QA review without hard-blocking next steps.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start space-x-2.5 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftAllowAutoRepair}
                      onChange={(e) => setDraftAllowAutoRepair(e.target.checked)}
                      className="mt-0.5 accent-blue-600"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        Allow Auto-Repair Scripts
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Automatically regenerate broken Playwright specs up to Max Retries.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start space-x-2.5 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftStopOnFailure}
                      onChange={(e) => setDraftStopOnFailure(e.target.checked)}
                      className="mt-0.5 accent-blue-600"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        Stop Immediately on Failure
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Abort retry loop on first failing test to prevent extra token burn.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Editable Base System Instruction */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Revise Base System Instruction
                </label>
                <textarea
                  rows={5}
                  value={draftSystemInstruction}
                  onChange={(e) => setDraftSystemInstruction(e.target.value)}
                  className="w-full p-3 text-xs font-mono leading-relaxed border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-slate-50/50"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={draftRevisionNote}
                  onChange={(e) => setDraftRevisionNote(e.target.value)}
                  placeholder="Optional revision note (e.g. 'Lowered token cap & enabled HITL')..."
                  className="flex-1 min-w-[220px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-blue-500 focus:outline-hidden"
                />
                <button
                  onClick={handleSaveAgentSettings}
                  disabled={saving}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 transition"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? "Saving..." : "Save Agent Config"}</span>
                </button>
              </div>

              {/* Optional Version History Drawer */}
              {showHistory && (
                <div className="mt-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Instruction Revision History
                  </h4>
                  {selectedAgent.instruction_history.length === 0 ? (
                    <p className="text-xs text-slate-500">No revisions recorded yet.</p>
                  ) : (
                    selectedAgent.instruction_history.map((rev) => (
                      <div
                        key={rev.version}
                        className="p-3 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            v{rev.version} — {rev.note}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(rev.updatedAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 font-mono text-[11px] line-clamp-2">
                          {rev.systemInstruction}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Additional Modular Instructions Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Additional User Instructions &amp; Guardrails
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Add modular rules (e.g., naming conventions, test data rules, security checks, viewport constraints). Enabled rules are automatically injected when this agent runs.
                </p>
              </div>

              <div className="space-y-2.5">
                {selectedAgent.additional_instructions.length === 0 ? (
                  <div className="p-4 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl text-center text-xs text-slate-500">
                    No extra instructions added yet. Add one below to customize this agent&apos;s behavior.
                  </div>
                ) : (
                  selectedAgent.additional_instructions.map((rule) => (
                    <div
                      key={rule.id}
                      className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 ${
                        rule.enabled
                          ? "bg-blue-50/40 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800"
                          : "bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 opacity-65"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {rule.title}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              rule.enabled
                                ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                                : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400"
                            }`}
                          >
                            {rule.enabled ? "Enabled" : "Disabled"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                          {rule.content}
                        </p>
                      </div>
                      <div className="flex items-center space-x-1.5 shrink-0">
                        <button
                          onClick={() => handleToggleRule(rule.id, !rule.enabled)}
                          disabled={saving}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-600"
                          title={rule.enabled ? "Disable rule" : "Enable rule"}
                        >
                          {rule.enabled ? (
                            <ToggleRight className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <ToggleLeft className="w-4 h-4 text-slate-400" />
                          )}
                        </button>
                        <button
                          onClick={() => handleDeleteRule(rule.id)}
                          disabled={saving}
                          className="p-1.5 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-800 text-red-600"
                          title="Delete rule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleAddRule} className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Add New Instruction
                </div>
                <input
                  type="text"
                  value={newRuleTitle}
                  onChange={(e) => setNewRuleTitle(e.target.value)}
                  placeholder="Rule title (e.g. 'Mobile Viewport Coverage' or 'Prefer data-testid')"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  required
                />
                <textarea
                  rows={3}
                  value={newRuleContent}
                  onChange={(e) => setNewRuleContent(e.target.value)}
                  placeholder="Instruction details the agent must follow during execution..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  required
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Instruction to Agent</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : (
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500">
            No agents loaded. Ensure the Express backend and PostgreSQL are running.
          </div>
        )}
      </div>

      {/* Create Custom Agent Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateCustomAgent}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60">
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                Create Custom Dynamic QA Agent
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Agent Name
                </label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g., Security & Auth Auditor Agent"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Role
                  </label>
                  <input
                    type="text"
                    value={customRole}
                    onChange={(e) => setCustomRole(e.target.value)}
                    placeholder="e.g., AppSec Specialist"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Collaborates on Stage
                  </label>
                  <select
                    value={customStage}
                    onChange={(e) => setCustomStage(e.target.value as AgentStage)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {STAGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={customDescription}
                  onChange={(e) => setCustomDescription(e.target.value)}
                  placeholder="Short summary of what this agent focuses on"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  System Instruction
                </label>
                <textarea
                  rows={4}
                  value={customInstruction}
                  onChange={(e) => setCustomInstruction(e.target.value)}
                  placeholder="Define detailed instructions this custom agent contributes during its stage..."
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  required
                />
              </div>
            </div>
            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                Create Agent
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
