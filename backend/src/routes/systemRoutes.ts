import { Router } from "express";
import { z } from "zod";
import { testDatabaseConnection } from "../db/pool.js";
import { listAgents, updateAgent } from "../services/agentService.js";
import { isGeminiConfigured } from "../services/geminiService.js";
import {
  discoverAvailableModels,
  getOrchestratorClientProfile,
} from "../services/modelDiscoveryService.js";
import {
  getSystemGuardrails,
  getUsageSummary,
  updateSystemGuardrails,
} from "../services/usageService.js";
import { env } from "../config/env.js";

const router = Router();

router.get("/health", async (_req, res) => {
  const dbConnected = await testDatabaseConnection();
  let agentCount = 0;
  let globalAiPaused = false;
  if (dbConnected) {
    try {
      const [agents, guardrails] = await Promise.all([listAgents(), getSystemGuardrails()]);
      agentCount = agents.length;
      globalAiPaused = Boolean(guardrails.global_ai_paused);
    } catch {
      agentCount = 0;
    }
  }

  res.json({
    status: dbConnected ? "ONLINE" : "DEGRADED",
    stack: {
      database: "PostgreSQL",
      backend: "Express.js + Node.js",
      frontend: "React (Next.js)",
      orchestration: "Native Node.js 7-Stage Pipeline with Dynamic AI Agents",
    },
    databaseConnected: dbConnected,
    geminiConfigured: isGeminiConfigured(),
    globalAiPaused,
    model: env.geminiModel,
    activeAgentsCount: agentCount,
    workflowSteps: [
      "1. Connect project repository",
      "2. AI scans the entire codebase",
      "3. Upload requirements document",
      "4. Generate test cases",
      "5. Generate E2E automation scripts",
      "6. Populate Kanban board",
      "7. Execute, review, and report",
    ],
  });
});

router.get("/models", async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === "true";
    const [discovery, settings] = await Promise.all([
      discoverAvailableModels(forceRefresh),
      getSystemGuardrails(),
    ]);
    res.json({
      ...discovery,
      activeOrchestratorClient: settings.orchestrator_client,
    });
  } catch (err) {
    next(err);
  }
});

router.post("/orchestrator-client", async (req, res, next) => {
  try {
    const schema = z.object({
      orchestrator_client: z.enum([
        "antigravity",
        "claude_code",
        "codex_cli",
        "gemini_api",
        "ollama",
      ]),
      apply_defaults: z.boolean().default(true),
    });
    const parsed = schema.parse(req.body);
    const settings = await updateSystemGuardrails({
      orchestrator_client: parsed.orchestrator_client,
    });

    let updatedAgents = await listAgents();
    if (parsed.apply_defaults) {
      const profile = await getOrchestratorClientProfile(parsed.orchestrator_client);
      if (profile) {
        await Promise.all(
          updatedAgents.map((agent) => {
            const def = profile.roleDefaults[agent.stage] || profile.roleDefaults.custom;
            if (!def) return Promise.resolve(agent);
            return updateAgent(agent.id, {
              model: def.model,
              thinking_effort: def.thinking_effort,
            });
          })
        );
        updatedAgents = await listAgents();
      }
    }

    res.json({
      orchestrator_client: settings.orchestrator_client,
      settings,
      agents: updatedAgents,
    });
  } catch (err) {
    next(err);
  }
});

router.get("/usage/summary", async (_req, res, next) => {
  try {
    const summary = await getUsageSummary();
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

router.post("/usage/kill-switch", async (req, res, next) => {
  try {
    const schema = z.object({
      global_ai_paused: z.boolean().optional(),
      global_daily_token_cap: z.number().int().min(0).max(100_000_000).optional(),
    });
    const parsed = schema.parse(req.body);
    const settings = await updateSystemGuardrails(parsed);
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

export default router;
