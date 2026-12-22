import { Router } from "express";
import { testDatabaseConnection } from "../db/pool.js";
import { listAgents } from "../services/agentService.js";
import { isGeminiConfigured } from "../services/geminiService.js";
import { discoverAvailableModels } from "../services/modelDiscoveryService.js";
import { env } from "../config/env.js";

const router = Router();

router.get("/health", async (_req, res) => {
  const dbConnected = await testDatabaseConnection();
  let agentCount = 0;
  if (dbConnected) {
    try {
      const agents = await listAgents();
      agentCount = agents.length;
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
    const discovery = await discoverAvailableModels(forceRefresh);
    res.json(discovery);
  } catch (err) {
    next(err);
  }
});

export default router;
