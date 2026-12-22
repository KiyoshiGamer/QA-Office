import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";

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

export interface GenerateJsonOptions {
  systemInstruction: string;
  userPrompt: string;
  model?: string;
  temperature?: number;
}

export async function generateStructuredJson<T>(
  options: GenerateJsonOptions
): Promise<{ data: T | null; usedFallback: boolean; error?: string }> {
  const ai = getClient();
  if (!ai) {
    return {
      data: null,
      usedFallback: true,
      error: "GEMINI_API_KEY not configured; using deterministic fallback engine.",
    };
  }

  try {
    const response = await ai.models.generateContent({
      model: options.model || env.geminiModel,
      contents: options.userPrompt,
      config: {
        systemInstruction: options.systemInstruction,
        temperature: options.temperature ?? env.geminiTemperature,
        responseMimeType: "application/json",
      },
    });

    const text = response.text || "";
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
