import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { ZodError } from "zod";
import { env } from "./config/env.js";
import { initializeDatabase } from "./db/init.js";
import systemRoutes from "./routes/systemRoutes.js";
import agentsRoutes from "./routes/agentsRoutes.js";
import projectsRoutes from "./routes/projectsRoutes.js";
import mcpRoutes from "./routes/mcpRoutes.js";
import playwrightIntegrationRoutes from "./routes/playwrightIntegrationRoutes.js";

const app = express();

app.use(
  cors({
    origin: [env.frontendOrigin, "http://localhost:3000", "http://127.0.0.1:3000"],
    credentials: true,
  })
);
app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));

// Root info
app.get("/", (_req, res) => {
  res.json({
    service: env.appName,
    architecture: "PERN Stack (PostgreSQL + Express + React + Node.js)",
    orchestration: "Native 7-Stage Pipeline with Dynamic AI Agents",
    endpoints: {
      health: "/api/health",
      agents: "/api/agents",
      projects: "/api/projects",
      mcp: "/api/mcp",
      playwrightIntegration: "/api/integrations/playwright",
    },
  });
});

app.use("/api", systemRoutes);
app.use("/api/agents", agentsRoutes);
app.use("/api/projects", projectsRoutes);
app.use("/api/mcp", mcpRoutes);
app.use("/api/integrations/playwright", playwrightIntegrationRoutes);

// Centralized Error Handler
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: "Validation failed",
      details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
    return;
  }

  const message = err instanceof Error ? err.message : "Internal server error";
  console.error("[Express Error]", err);
  res.status(500).json({ error: message });
});

async function start() {
  try {
    await initializeDatabase();
  } catch (err) {
    console.error("[Startup] PostgreSQL initialization failed:", (err as Error).message);
    console.error("[Startup] Verify DATABASE_URL in .env and ensure PostgreSQL is running.");
  }

  app.listen(env.port, () => {
    console.log(
      `[QA-Office PERN Backend] Express server listening on http://127.0.0.1:${env.port}`
    );
  });
}

start();
