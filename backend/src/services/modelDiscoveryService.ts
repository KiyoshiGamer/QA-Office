import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";
import type {
  DetectedModel,
  DetectedRuntime,
  OrchestratorClientId,
  OrchestratorClientProfile,
} from "../types/index.js";

const execFileAsync = promisify(execFile);

export interface ModelDiscoveryResult {
  models: DetectedModel[];
  runtimes: DetectedRuntime[];
  orchestratorClients: OrchestratorClientProfile[];
  recommendedModel: string | null;
  checkedAt: string;
}

let cachedDiscovery: { expiresAt: number; result: ModelDiscoveryResult } | null = null;
const CACHE_TTL_MS = 60_000;

async function checkBinaryInstalled(bin: string): Promise<boolean> {
  const cmd = process.platform === "win32" ? "where" : "which";
  try {
    await execFileAsync(cmd, [bin], { timeout: 2000 });
    return true;
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url: string, timeoutMs = 1000): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function detectGeminiModels(): Promise<{ models: DetectedModel[]; runtime: DetectedRuntime }> {
  if (!env.geminiApiKey || env.geminiApiKey === "your_gemini_api_key_here") {
    return {
      models: [],
      runtime: {
        name: "Google Gemini API",
        available: false,
        details: "GEMINI_API_KEY not set in .env",
      },
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
    const pager = await ai.models.list({ config: { pageSize: 100 } });
    const found: DetectedModel[] = [];

    for await (const m of pager) {
      const rawName = (m.name || "").replace(/^models\//, "");
      if (!rawName.startsWith("gemini-")) continue;
      // Skip embedding / image / video / tts / robotics / deprecated 1.0 models
      if (/embedding|imagen|veo|tts|audio|live|aqa|bisociat|learnlm/i.test(rawName)) continue;

      const actions = m.supportedActions || [];
      if (actions.length > 0 && !actions.includes("generateContent")) continue;

      found.push({
        id: rawName,
        label: m.displayName ? `${m.displayName} (${rawName})` : rawName,
        provider: "gemini",
        available: true,
        contextWindow: m.inputTokenLimit,
        description: m.description,
      });
    }

    // Prioritize newer stable flash/pro models first
    found.sort((a, b) => {
      const score = (id: string) =>
        id === "gemini-2.5-flash"
          ? 0
          : id === "gemini-2.5-pro"
          ? 1
          : id.includes("2.5")
          ? 2
          : id.includes("2.0")
          ? 3
          : 4;
      return score(a.id) - score(b.id) || a.id.localeCompare(b.id);
    });

    return {
      models: found,
      runtime: {
        name: "Google Gemini API",
        available: found.length > 0,
        details: found.length > 0 ? `${found.length} Gemini model(s) live` : "No Gemini models returned",
      },
    };
  } catch (err) {
    return {
      models: [],
      runtime: {
        name: "Google Gemini API",
        available: false,
        details: `API check failed: ${(err as Error).message.slice(0, 80)}`,
      },
    };
  }
}

async function detectOllamaModels(): Promise<{ models: DetectedModel[]; runtime: DetectedRuntime }> {
  const res = await fetchWithTimeout("http://127.0.0.1:11434/api/tags", 900);
  if (!res || !res.ok) {
    const installed = await checkBinaryInstalled("ollama");
    return {
      models: [],
      runtime: {
        name: "Ollama (Local)",
        available: false,
        details: installed ? "Installed (service not running on :11434)" : "Not installed",
      },
    };
  }

  try {
    const body = (await res.json()) as { models?: { name: string; size?: number }[] };
    const models: DetectedModel[] = (body.models || []).map((m) => ({
      id: `ollama:${m.name}`,
      label: `Ollama — ${m.name}`,
      provider: "ollama",
      available: true,
      description: "Local Ollama model running on 127.0.0.1:11434",
    }));

    return {
      models,
      runtime: {
        name: "Ollama (Local)",
        available: true,
        details: `${models.length} local model(s) ready`,
      },
    };
  } catch {
    return {
      models: [],
      runtime: { name: "Ollama (Local)", available: false, details: "Invalid response from :11434" },
    };
  }
}

async function detectLocalOpenAiServer(): Promise<{
  models: DetectedModel[];
  runtime: DetectedRuntime;
}> {
  const res = await fetchWithTimeout("http://127.0.0.1:1234/v1/models", 800);
  if (!res || !res.ok) {
    return {
      models: [],
      runtime: {
        name: "LM Studio / Local OpenAI",
        available: false,
        details: "No local server on :1234",
      },
    };
  }

  try {
    const body = (await res.json()) as { data?: { id: string }[] };
    const models: DetectedModel[] = (body.data || []).map((m) => ({
      id: `local:${m.id}`,
      label: `Local — ${m.id}`,
      provider: "local_openai",
      available: true,
      description: "Local OpenAI-compatible server on 127.0.0.1:1234",
    }));
    return {
      models,
      runtime: {
        name: "LM Studio / Local OpenAI",
        available: true,
        details: `${models.length} local model(s) loaded`,
      },
    };
  } catch {
    return {
      models: [],
      runtime: { name: "LM Studio / Local OpenAI", available: false, details: "Unreadable response" },
    };
  }
}

export function buildOrchestratorClientProfiles(params: {
  geminiModels: DetectedModel[];
  geminiAvailable: boolean;
  geminiDetails: string;
  localModels: DetectedModel[];
  ollamaAvailable: boolean;
  ollamaDetails: string;
  hasAgy: boolean;
  hasClaude: boolean;
  hasCodex: boolean;
}): OrchestratorClientProfile[] {
  const geminiApiModels =
    params.geminiModels.length > 0
      ? params.geminiModels.map((m) => ({ id: m.id, label: m.label }))
      : [
          { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
          { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
          { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite" },
        ];

  const defaultGeminiFast = geminiApiModels[0]?.id || "gemini-2.5-flash";
  const defaultGeminiPro =
    geminiApiModels.find((m) => m.id.includes("pro"))?.id || defaultGeminiFast;

  const localClientModels =
    params.localModels.length > 0
      ? params.localModels.map((m) => ({ id: m.id, label: m.label }))
      : [{ id: "ollama:qwen2.5-coder", label: "Qwen 2.5 Coder (Local)" }];
  const defaultLocal = localClientModels[0].id;

  return [
    {
      id: "antigravity",
      label: "Antigravity",
      available: params.hasAgy,
      details: params.hasAgy ? "Antigravity CLI / MCP ready" : "MCP / Antigravity client",
      notes: [
        "Routes each QA role to its assigned Antigravity model and thinking effort below.",
        "One Antigravity session orchestrates codebase scanning, test planning, Playwright generation, and review.",
        "Protected stages can still require human approval before advancing.",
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
      available: params.hasClaude,
      details: params.hasClaude ? "Detected on this machine" : "Select for Claude Code MCP workflow",
      notes: [
        "One Claude Code session orchestrates each QA role with its configured Opus / Sonnet / Haiku model and effort.",
        "High-reasoning roles (Test Planner & QA Reporter) default to Opus; fast coding/triage roles default to Sonnet.",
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
      available: params.hasCodex,
      details: params.hasCodex ? "Detected on this machine" : "Select for Codex CLI workflow",
      notes: [
        "Routes each QA role through Codex CLI using the selected OpenAI / Codex model and reasoning effort.",
        "Each task receives its role's model and effort configuration below.",
        "Protected stages require human approval when enabled.",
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
    {
      id: "gemini_api",
      label: "Gemini API (Direct)",
      available: params.geminiAvailable,
      details: params.geminiDetails,
      notes: [
        "Calls Google Gemini API directly from the QA-Office backend using GEMINI_API_KEY.",
        "Per-role thinking effort maps directly to Gemini thinkingBudget / thinkingLevel.",
        "Only live models available to your Gemini API key are listed.",
      ],
      models: geminiApiModels,
      roleDefaults: {
        codebase_scan: { model: defaultGeminiFast, thinking_effort: "medium" },
        test_planning: { model: defaultGeminiPro, thinking_effort: "high" },
        test_automation: { model: defaultGeminiPro, thinking_effort: "high" },
        execution_review: { model: defaultGeminiFast, thinking_effort: "medium" },
        qa_reporting: { model: defaultGeminiFast, thinking_effort: "low" },
        custom: { model: defaultGeminiFast, thinking_effort: "medium" },
      },
    },
    {
      id: "ollama",
      label: "Ollama / Local LLM",
      available: params.ollamaAvailable || params.localModels.length > 0,
      details: params.ollamaDetails,
      notes: [
        "Runs all QA roles privately against locally hosted Ollama (:11434) or LM Studio (:1234) models.",
        "Zero external API token cost; respects each role's model and effort setting.",
      ],
      models: localClientModels,
      roleDefaults: {
        codebase_scan: { model: defaultLocal, thinking_effort: "medium" },
        test_planning: { model: defaultLocal, thinking_effort: "high" },
        test_automation: { model: defaultLocal, thinking_effort: "high" },
        execution_review: { model: defaultLocal, thinking_effort: "low" },
        qa_reporting: { model: defaultLocal, thinking_effort: "medium" },
        custom: { model: defaultLocal, thinking_effort: "medium" },
      },
    },
  ];
}

export async function getOrchestratorClientProfile(
  clientId: OrchestratorClientId
): Promise<OrchestratorClientProfile | null> {
  const discovery = await discoverAvailableModels(false);
  return discovery.orchestratorClients.find((c) => c.id === clientId) || null;
}

export async function discoverAvailableModels(forceRefresh = false): Promise<ModelDiscoveryResult> {
  if (!forceRefresh && cachedDiscovery && cachedDiscovery.expiresAt > Date.now()) {
    return cachedDiscovery.result;
  }

  const [gemini, ollama, localOpenAi, hasAgy, hasClaude, hasCodex] = await Promise.all([
    detectGeminiModels(),
    detectOllamaModels(),
    detectLocalOpenAiServer(),
    checkBinaryInstalled("agy"),
    checkBinaryInstalled("claude"),
    checkBinaryInstalled("codex"),
  ]);

  const models: DetectedModel[] = [...gemini.models, ...ollama.models, ...localOpenAi.models];

  const orchestratorClients = buildOrchestratorClientProfiles({
    geminiModels: gemini.models,
    geminiAvailable: gemini.runtime.available,
    geminiDetails: gemini.runtime.details,
    localModels: [...ollama.models, ...localOpenAi.models],
    ollamaAvailable: ollama.runtime.available,
    ollamaDetails: ollama.runtime.details,
    hasAgy,
    hasClaude,
    hasCodex,
  });

  // Expose installed local CLI / MCP agent runtimes as selectable execution targets
  if (hasAgy) {
    models.push({
      id: "antigravity:mcp",
      label: "Antigravity (Connected via MCP)",
      provider: "antigravity",
      available: true,
      description: "Delegates generation/execution to your connected Antigravity session via MCP.",
    });
  }
  if (hasClaude) {
    models.push({
      id: "claude-code:cli",
      label: "Claude Code CLI (Installed on Machine)",
      provider: "antigravity",
      available: true,
      description: "Detected local Claude Code CLI on this computer.",
    });
  }

  const runtimes: DetectedRuntime[] = [
    gemini.runtime,
    ollama.runtime,
    localOpenAi.runtime,
    {
      name: "Antigravity CLI (agy)",
      available: hasAgy,
      details: hasAgy ? "Detected on this machine (MCP ready)" : "Not found in PATH",
    },
    {
      name: "Claude Code CLI",
      available: hasClaude,
      details: hasClaude ? "Detected on this machine" : "Not found in PATH",
    },
    {
      name: "Codex CLI",
      available: hasCodex,
      details: hasCodex ? "Detected on this machine" : "Not found in PATH",
    },
  ];

  const recommendedModel = models[0]?.id || null;
  const result: ModelDiscoveryResult = {
    models,
    runtimes,
    orchestratorClients,
    recommendedModel,
    checkedAt: new Date().toISOString(),
  };

  cachedDiscovery = { expiresAt: Date.now() + CACHE_TTL_MS, result };
  return result;
}
