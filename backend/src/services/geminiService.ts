import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { env } from "../config/env.js";
import { pool } from "../db/pool.js";
import { discoverAvailableModels } from "./modelDiscoveryService.js";
import { getGlobalTokensUsedToday, getSystemGuardrails } from "./usageService.js";
import type { ThinkingEffort } from "../types/index.js";

let client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI | null {
  if (!env.geminiApiKey || env.geminiApiKey === "your_gemini_api_key_here") {
    return null;
  }
  if (!client) {
    client = new GoogleGenAI({ apiKey: env.geminiApiKey });
  }
  return client;
}

export function isGeminiConfigured(): boolean {
  return getClient() !== null;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export async function getAgentTokensUsedToday(agentId: string): Promise<number> {
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(total_tokens), 0)::int AS used
     FROM token_usage_logs
     WHERE agent_id = $1 AND created_at >= CURRENT_DATE`,
    [agentId]
  );
  return Number(rows[0]?.used ?? 0);
}

async function recordTokenUsage(params: {
  projectId?: string | null;
  agentId?: string | null;
  agentSlug?: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO token_usage_logs (
        project_id, agent_id, agent_slug, model, prompt_tokens, completion_tokens, total_tokens
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        params.projectId || null,
        params.agentId || null,
        params.agentSlug || "unknown",
        params.model,
        params.promptTokens,
        params.completionTokens,
        params.totalTokens,
      ]
    );
  } catch (err) {
    console.warn("[TokenUsage] Failed to record token usage:", (err as Error).message);
  }
}

async function callOllamaJson(
  modelName: string,
  systemInstruction: string,
  userPrompt: string,
  temperature: number,
  maxOutputTokens: number,
  timeoutMs: number
): Promise<{ text: string; promptTokens: number; completionTokens: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("http://127.0.0.1:11434/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model: modelName,
        stream: false,
        format: "json",
        options: { temperature, num_predict: maxOutputTokens },
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Ollama returned HTTP ${res.status}`);
    const body = (await res.json()) as {
      message?: { content?: string };
      prompt_eval_count?: number;
      eval_count?: number;
    };
    return {
      text: body.message?.content || "",
      promptTokens: body.prompt_eval_count || Math.ceil(userPrompt.length / 4),
      completionTokens: body.eval_count || Math.ceil((body.message?.content?.length || 0) / 4),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callLocalOpenAiJson(
  modelName: string,
  systemInstruction: string,
  userPrompt: string,
  temperature: number,
  maxOutputTokens: number,
  timeoutMs: number,
  thinkingEffort?: ThinkingEffort
): Promise<{ text: string; promptTokens: number; completionTokens: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("http://127.0.0.1:1234/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model: modelName,
        temperature,
        max_tokens: maxOutputTokens,
        ...(thinkingEffort ? { reasoning_effort: thinkingEffort } : {}),
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Local OpenAI server returned HTTP ${res.status}`);
    const body = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = body.choices?.[0]?.message?.content || "";
    return {
      text,
      promptTokens: body.usage?.prompt_tokens || Math.ceil(userPrompt.length / 4),
      completionTokens: body.usage?.completion_tokens || Math.ceil(text.length / 4),
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface GenerateJsonOptions {
  systemInstruction: string;
  userPrompt: string;
  model?: string;
  thinkingEffort?: ThinkingEffort;
  temperature?: number;
  projectId?: string | null;
  agentId?: string | null;
  agentSlug?: string;
  maxOutputTokens?: number;
  maxInputChars?: number;
  timeoutMs?: number;
  dailyTokenBudget?: number;
}

function buildGeminiThinkingConfig(
  model: string,
  effort?: ThinkingEffort
): { thinkingLevel?: ThinkingLevel; thinkingBudget?: number } | undefined {
  if (!effort) return undefined;
  const lower = model.toLowerCase();
  // Gemini 3.x models use thinkingLevel
  if (lower.includes("gemini-3")) {
    const levelMap: Record<ThinkingEffort, ThinkingLevel> = {
      low: ThinkingLevel.LOW,
      medium: ThinkingLevel.MEDIUM,
      high: ThinkingLevel.HIGH,
    };
    return { thinkingLevel: levelMap[effort] };
  }
  // Gemini 2.5 models support thinkingBudget in tokens
  if (lower.includes("gemini-2.5")) {
    const budgetMap: Record<ThinkingEffort, number> = {
      low: 1024,
      medium: 4096,
      high: 16384,
    };
    return { thinkingBudget: budgetMap[effort] };
  }
  return undefined;
}

export async function generateStructuredJson<T>(
  options: GenerateJsonOptions
): Promise<{ data: T | null; usedFallback: boolean; budgetExceeded?: boolean; error?: string }> {
  const maxOutputTokens = Math.max(256, Math.min(options.maxOutputTokens ?? 4096, 65536));
  const maxInputChars = Math.max(2000, Math.min(options.maxInputChars ?? 32000, 200000));
  const timeoutMs = Math.max(5000, Math.min(options.timeoutMs ?? 45000, 180000));
  const dailyBudget = options.dailyTokenBudget ?? 200000;

  // 0. Global Emergency Kill-Switch & Global Daily Token Cap
  const sysGuardrails = await getSystemGuardrails();
  if (sysGuardrails.global_ai_paused) {
    return {
      data: null,
      usedFallback: true,
      budgetExceeded: true,
      error: "Global AI Kill-Switch is active. All LLM calls are paused.",
    };
  }
  if (sysGuardrails.global_daily_token_cap > 0) {
    const globalUsed = await getGlobalTokensUsedToday();
    if (globalUsed >= sysGuardrails.global_daily_token_cap) {
      return {
        data: null,
        usedFallback: true,
        budgetExceeded: true,
        error: `Global daily token cap (${sysGuardrails.global_daily_token_cap.toLocaleString()}) reached.`,
      };
    }
  }

  // 1. Protect against token burn: enforce daily token budget per agent
  if (options.agentId && dailyBudget > 0) {
    const usedToday = await getAgentTokensUsedToday(options.agentId);
    if (usedToday >= dailyBudget) {
      const msg = `Daily token budget (${dailyBudget.toLocaleString()}) reached for ${
        options.agentSlug || "agent"
      } (${usedToday.toLocaleString()} used today). Using safe fallback.`;
      console.warn("[Guardrail]", msg);
      return { data: null, usedFallback: true, budgetExceeded: true, error: msg };
    }
  }

  // 2. Cap prompt length to prevent runaway input token bills
  const safePrompt =
    options.userPrompt.length > maxInputChars
      ? `${options.userPrompt.slice(0, maxInputChars)}\n\n[Truncated to ${maxInputChars} chars by agent input guardrail]`
      : options.userPrompt;

  const requestedModel = (options.model || env.geminiModel).trim();

  // 3. Support locally detected Ollama or LM Studio models directly
  if (requestedModel.startsWith("ollama:")) {
    try {
      const out = await callOllamaJson(
        requestedModel.slice("ollama:".length),
        options.systemInstruction,
        safePrompt,
        options.temperature ?? env.geminiTemperature,
        maxOutputTokens,
        timeoutMs
      );
      await recordTokenUsage({
        projectId: options.projectId,
        agentId: options.agentId,
        agentSlug: options.agentSlug,
        model: requestedModel,
        promptTokens: out.promptTokens,
        completionTokens: out.completionTokens,
        totalTokens: out.promptTokens + out.completionTokens,
      });
      return { data: JSON.parse(extractJsonText(out.text)) as T, usedFallback: false };
    } catch (err) {
      return { data: null, usedFallback: true, error: (err as Error).message };
    }
  }

  if (requestedModel.startsWith("local:")) {
    try {
      const out = await callLocalOpenAiJson(
        requestedModel.slice("local:".length),
        options.systemInstruction,
        safePrompt,
        options.temperature ?? env.geminiTemperature,
        maxOutputTokens,
        timeoutMs,
        options.thinkingEffort
      );
      await recordTokenUsage({
        projectId: options.projectId,
        agentId: options.agentId,
        agentSlug: options.agentSlug,
        model: requestedModel,
        promptTokens: out.promptTokens,
        completionTokens: out.completionTokens,
        totalTokens: out.promptTokens + out.completionTokens,
      });
      return { data: JSON.parse(extractJsonText(out.text)) as T, usedFallback: false };
    } catch (err) {
      return { data: null, usedFallback: true, error: (err as Error).message };
    }
  }

  // 4. Google Gemini API with auto-validation against detected available models
  const ai = getClient();
  if (!ai) {
    return {
      data: null,
      usedFallback: true,
      error: "GEMINI_API_KEY not configured; using deterministic fallback engine.",
    };
  }

  let effectiveModel = requestedModel;
  try {
    const discovery = await discoverAvailableModels(false);
    const geminiModels = discovery.models.filter((m) => m.provider === "gemini");
    if (
      geminiModels.length > 0 &&
      !geminiModels.some((m) => m.id === effectiveModel)
    ) {
      console.warn(
        `[Guardrail] Model "${effectiveModel}" not available on this machine/key; switching to detected "${geminiModels[0].id}".`
      );
      effectiveModel = geminiModels[0].id;
    }
  } catch {
    // Proceed with requested model if discovery check fails
  }

  try {
    const thinkingConfig = buildGeminiThinkingConfig(effectiveModel, options.thinkingEffort);
    const makeRequest = (includeThinking: boolean) => {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`LLM request timed out after ${timeoutMs}ms`)), timeoutMs)
      );
      return Promise.race([
        ai.models.generateContent({
          model: effectiveModel,
          contents: safePrompt,
          config: {
            systemInstruction: options.systemInstruction,
            temperature: options.temperature ?? env.geminiTemperature,
            maxOutputTokens,
            responseMimeType: "application/json",
            ...(includeThinking && thinkingConfig ? { thinkingConfig } : {}),
          },
        }),
        timeoutPromise,
      ]);
    };

    let response;
    try {
      response = await makeRequest(true);
    } catch (firstErr) {
      const errMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      if (thinkingConfig && /thinking/i.test(errMsg)) {
        console.warn(
          `[GeminiService] Model "${effectiveModel}" rejected thinkingConfig; retrying without it.`
        );
        response = await makeRequest(false);
      } else {
        throw firstErr;
      }
    }

    const text = response.text || "";
    const usage = response.usageMetadata;
    const promptTokens = usage?.promptTokenCount ?? Math.ceil(safePrompt.length / 4);
    const completionTokens = usage?.candidatesTokenCount ?? Math.ceil(text.length / 4);
    const totalTokens = usage?.totalTokenCount ?? promptTokens + completionTokens;

    await recordTokenUsage({
      projectId: options.projectId,
      agentId: options.agentId,
      agentSlug: options.agentSlug,
      model: effectiveModel,
      promptTokens,
      completionTokens,
      totalTokens,
    });

    if (!text.trim()) {
      return { data: null, usedFallback: true, error: "Empty response from Gemini." };
    }

    const parsed = JSON.parse(extractJsonText(text)) as T;
    return { data: parsed, usedFallback: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn("[GeminiService] Falling back due to error:", message);
    return { data: null, usedFallback: true, error: message };
  }
}
