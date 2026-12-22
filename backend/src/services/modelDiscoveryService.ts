import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";
import type { DetectedModel, DetectedRuntime } from "../types/index.js";

const execFileAsync = promisify(execFile);

export interface ModelDiscoveryResult {
  models: DetectedModel[];
  runtimes: DetectedRuntime[];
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

  const models = [...gemini.models, ...ollama.models, ...localOpenAi.models];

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
    recommendedModel,
    checkedAt: new Date().toISOString(),
  };

  cachedDiscovery = { expiresAt: Date.now() + CACHE_TTL_MS, result };
  return result;
}
