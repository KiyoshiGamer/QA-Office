"use client";

import React, { useState } from "react";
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
} from "lucide-react";
import { qaApi, type AgentStage, type DynamicAgent } from "../lib/api";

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

  const selectedAgent = agents.find((a) => a.id === selectedId) || agents[0] || null;

  // Editable form state synced when switching agents
  const [draftSystemInstruction, setDraftSystemInstruction] = useState(
    selectedAgent?.system_instruction || ""
  );
  const [draftRevisionNote, setDraftRevisionNote] = useState("");
  const [draftModel, setDraftModel] = useState(selectedAgent?.model || "gemini-2.5-flash");
  const [draftTemp, setDraftTemp] = useState(selectedAgent?.temperature ?? 0.2);

  // New additional instruction rule state
  const [newRuleTitle, setNewRuleTitle] = useState("");
  const [newRuleContent, setNewRuleContent] = useState("");

  // Create custom agent modal state
  const [customName, setCustomName] = useState("");
  const [customRole, setCustomRole] = useState("");
  const [customStage, setCustomStage] = useState<AgentStage>("test_planning");
  const [customDescription, setCustomDescription] = useState("");
  const [customInstruction, setCustomInstruction] = useState("");

  const selectAgent = (agent: DynamicAgent) => {
    setSelectedId(agent.id);
    setDraftSystemInstruction(agent.system_instruction);
    setDraftModel(agent.model);
    setDraftTemp(agent.temperature);
    setDraftRevisionNote("");
    setShowHistory(false);
  };

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleSaveBaseInstruction = async () => {
    if (!selectedAgent) return;
    setSaving(true);
    try {
      await qaApi.updateAgent(selectedAgent.id, {
        system_instruction: draftSystemInstruction,
        model: draftModel,
        temperature: draftTemp,
        revision_note: draftRevisionNote.trim() || "Revised base system instruction",
      });
      await onAgentsChanged();
      setDraftRevisionNote("");
      notify(`Saved revised instructions for ${selectedAgent.name}`);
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
      setDraftSystemInstruction(agent.system_instruction);
      await onAgentsChanged();
      notify(`Reset ${selectedAgent.name} to default instructions`);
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

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div>
          <div className="flex items-center space-x-2">
            <Sparkles className="w-5 h-5 text-blue-600" />
            <h2 className="text-lg font-bold text-slate-900">Dynamic AI Agent Studio</h2>
            <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-blue-50 text-blue-700 border border-blue-200">
              PostgreSQL Persisted
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Revise any agent&apos;s base prompt, attach custom instruction rules, or spawn specialized custom agents. Every pipeline step reads live instructions from PostgreSQL at runtime.
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition"
        >
          <Plus className="w-4 h-4" />
          <span>New Custom Agent</span>
        </button>
      </div>

      {toast && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center justify-between">
          <span className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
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
            return (
              <div
                key={agent.id}
                onClick={() => selectAgent(agent)}
                className={`p-4 rounded-xl border cursor-pointer transition ${
                  isSelected
                    ? "bg-blue-50/70 border-blue-500 shadow-xs"
                    : "bg-white border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <Bot className={`w-4 h-4 ${isSelected ? "text-blue-600" : "text-slate-500"}`} />
                    <h3 className="text-sm font-bold text-slate-900">{agent.name}</h3>
                  </div>
                  <div className="flex items-center space-x-1">
                    {agent.is_custom && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-purple-100 text-purple-700">
                        Custom
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded ${
                        agent.is_active
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {agent.is_active ? "Active" : "Paused"}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-slate-500 mt-1">{agent.role}</p>
                <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                    {STAGE_OPTIONS.find((s) => s.value === agent.stage)?.label || agent.stage}
                  </span>
                  <span className="font-semibold text-blue-700">
                    +{enabledRulesCount} extra rule{enabledRulesCount === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Instruction Editor */}
        {selectedAgent ? (
          <div className="lg:col-span-8 space-y-5">
            {/* Base Instruction Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-base font-bold text-slate-900">{selectedAgent.name}</h3>
                    <span className="text-xs text-slate-400 font-mono">({selectedAgent.slug})</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{selectedAgent.description}</p>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => handleToggleAgentActive(selectedAgent)}
                    disabled={saving}
                    className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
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
                    className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>History ({selectedAgent.instruction_history.length})</span>
                  </button>

                  <button
                    onClick={handleResetAgent}
                    disabled={saving}
                    className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>

                  {selectedAgent.is_custom && (
                    <button
                      onClick={() => handleDeleteCustomAgent(selectedAgent)}
                      disabled={saving}
                      className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Model + Temperature controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center space-x-1">
                    <Sliders className="w-3.5 h-3.5 text-slate-400" />
                    <span>AI Model</span>
                  </label>
                  <input
                    type="text"
                    value={draftModel}
                    onChange={(e) => setDraftModel(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Temperature ({draftTemp})
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.1}
                    value={draftTemp}
                    onChange={(e) => setDraftTemp(Number(e.target.value))}
                    className="w-full accent-blue-600 mt-1.5"
                  />
                </div>
              </div>

              {/* Editable Base System Instruction */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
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
                  placeholder="Optional revision note (e.g. 'Enforce strict OWASP checks')..."
                  className="flex-1 min-w-[220px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-1 focus:ring-blue-500 focus:outline-hidden"
                />
                <button
                  onClick={handleSaveBaseInstruction}
                  disabled={saving}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 transition"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? "Saving..." : "Save Revised Instruction"}</span>
                </button>
              </div>

              {/* Optional Version History Drawer */}
              {showHistory && (
                <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <h4 className="text-xs font-bold text-slate-800">Instruction Revision History</h4>
                  {selectedAgent.instruction_history.length === 0 ? (
                    <p className="text-xs text-slate-500">No revisions recorded yet.</p>
                  ) : (
                    selectedAgent.instruction_history.map((rev) => (
                      <div
                        key={rev.version}
                        className="p-3 bg-white rounded-lg border border-slate-200 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800">
                            v{rev.version} — {rev.note}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(rev.updatedAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-slate-600 font-mono text-[11px] line-clamp-2">
                          {rev.systemInstruction}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Additional Modular Instructions Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Additional User Instructions & Guardrails
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add modular rules (e.g., naming conventions, test data rules, security checks, viewport constraints). Enabled rules are automatically injected when this agent runs.
                </p>
              </div>

              {/* Existing Rules */}
              <div className="space-y-2.5">
                {selectedAgent.additional_instructions.length === 0 ? (
                  <div className="p-4 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500">
                    No extra instructions added yet. Add one below to customize this agent&apos;s behavior.
                  </div>
                ) : (
                  selectedAgent.additional_instructions.map((rule) => (
                    <div
                      key={rule.id}
                      className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 ${
                        rule.enabled
                          ? "bg-blue-50/40 border-blue-200"
                          : "bg-slate-50 border-slate-200 opacity-65"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="text-xs font-bold text-slate-900">{rule.title}</span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              rule.enabled
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            {rule.enabled ? "Enabled" : "Disabled"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 whitespace-pre-wrap">{rule.content}</p>
                      </div>
                      <div className="flex items-center space-x-1.5 shrink-0">
                        <button
                          onClick={() => handleToggleRule(rule.id, !rule.enabled)}
                          disabled={saving}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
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
                          className="p-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-600"
                          title="Delete rule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Add New Instruction Rule Form */}
              <form
                onSubmit={handleAddRule}
                className="pt-4 border-t border-slate-100 space-y-3"
              >
                <div className="text-xs font-bold text-slate-700">Add New Instruction</div>
                <input
                  type="text"
                  value={newRuleTitle}
                  onChange={(e) => setNewRuleTitle(e.target.value)}
                  placeholder="Rule title (e.g. 'Mobile Viewport Coverage' or 'Prefer data-testid')"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  required
                />
                <textarea
                  rows={3}
                  value={newRuleContent}
                  onChange={(e) => setNewRuleContent(e.target.value)}
                  placeholder="Instruction details the agent must follow during execution..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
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
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            No agents loaded. Ensure the Express backend and PostgreSQL are running.
          </div>
        )}
      </div>

      {/* Create Custom Agent Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateCustomAgent}
            className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="font-bold text-slate-900 text-sm">Create Custom Dynamic QA Agent</h3>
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
                <label className="block text-xs font-bold text-slate-700 mb-1">Agent Name</label>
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
                  <label className="block text-xs font-bold text-slate-700 mb-1">Role</label>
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
                  <label className="block text-xs font-bold text-slate-700 mb-1">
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
                <label className="block text-xs font-bold text-slate-700 mb-1">Description</label>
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
                <label className="block text-xs font-bold text-slate-700 mb-1">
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
            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 rounded-lg"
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
