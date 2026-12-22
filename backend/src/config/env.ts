import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env first, then backend/.env if present
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

function normalizePostgresUrl(rawUrl: string | undefined): string {
  const fallback = "postgresql://postgres:postgres@localhost:5432/qa_office";
  if (!rawUrl || !rawUrl.trim()) return fallback;
  // Smoothly convert legacy SQLAlchemy asyncpg URLs to standard pg URLs
  return rawUrl.trim().replace(/^postgresql\+asyncpg:\/\//i, "postgresql://");
}

export const env = {
  appName: process.env.APP_NAME || "QA-Office",
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.APP_PORT || process.env.PORT || 8008),
  frontendOrigin: process.env.FRONTEND_ORIGIN || "http://localhost:3000",
  databaseUrl: normalizePostgresUrl(process.env.DATABASE_URL),
  geminiApiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  geminiTemperature: Number(process.env.GEMINI_TEMPERATURE ?? 0.2),
  playwrightHeadless: (process.env.PLAYWRIGHT_HEADLESS ?? "true") !== "false",
  playwrightTimeoutMs: Number(process.env.PLAYWRIGHT_TIMEOUT_MS || 30000),
  maxAgentRetries: Number(process.env.MAX_AGENT_RETRIES || 3),
  githubToken: process.env.GITHUB_TOKEN || "",
  workspacesDir: path.resolve(__dirname, "../../workspaces"),
  uploadsDir: path.resolve(__dirname, "../../uploads"),
};
