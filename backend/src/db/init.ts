import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { env } from "../config/env.js";
import { pool } from "./pool.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_AGENTS = [
  {
    slug: "codebase_scanner",
    name: "Codebase Scanner Agent",
    role: "Full-Stack Architecture & Codebase Analyst",
    stage: "codebase_scan",
    thinking_effort: "medium",
    description:
      "Scans the entire connected repository to map frontend views/components, backend routes, APIs, database models, authentication flows, and risk areas.",
    default_instruction:
      "You are a senior staff full-stack engineer conducting a comprehensive QA codebase audit. Analyze frontend pages/components, backend APIs/routes, database schemas, authentication/authorization flows, and existing features. Highlight high-risk areas that need thorough E2E and API test coverage. Always return strictly valid JSON.",
  },
  {
    slug: "test_planner",
    name: "Test Planning Agent",
    role: "QA Test Architect & Coverage Strategist",
    stage: "test_planning",
    thinking_effort: "high",
    description:
      "Synthesizes codebase architecture and uploaded SRS/requirements documents into prioritized test scenarios, detailed test cases, expected outcomes, and coverage mappings.",
    default_instruction:
      "You are a Principal QA Architect. Cross-reference the scanned codebase capabilities against all uploaded SRS, user stories, and requirements documents. Design comprehensive positive, negative, boundary, and security test cases with clear preconditions, step-by-step actions, expected results, priority levels (Critical/High/Medium/Low), and coverage areas. Always return strictly valid JSON.",
  },
  {
    slug: "test_automation",
    name: "Test Automation Agent",
    role: "Playwright E2E & Page Object Engineer",
    stage: "test_automation",
    thinking_effort: "high",
    description:
      "Generates maintainable Playwright TypeScript automation suites following the qa-automation/ architecture (pages, fixtures, api clients, e2e/api/smoke specs, utils, data, config, and CI).",
    default_instruction:
      "You are a Principal SDET specializing in Playwright TypeScript automation. Generate clean, resilient Playwright suites following the standard qa-automation/ project folder structure: pages/ (BasePage.ts and feature POMs), fixtures/testFixtures.ts, api/ (API helper clients), tests/e2e/<feature>/*.spec.ts, tests/api/*.api.spec.ts, tests/smoke/smoke.spec.ts, utils/ (dataGenerator.ts, helpers.ts), and data/ (users.json, payloads/). Use role-based, label-based, or test-id locators aligned with the analyzed frontend components and API routes. Avoid brittle CSS selectors or hardcoded sleeps. When given failure diagnostics, repair only the broken automation code while preserving valid assertions. Always return strictly valid JSON.",
  },
  {
    slug: "execution_investigator",
    name: "Execution & Investigation Agent",
    role: "Test Runner & Failure Triage Specialist",
    stage: "execution_review",
    thinking_effort: "medium",
    description:
      "Executes automated Playwright test suites, inspects failures, distinguishes real application defects from flaky/broken test scripts, and triggers targeted script repair.",
    default_instruction:
      "You are a QA Reliability & Triage Engineer. Analyze test execution outcomes, stack traces, and assertions to accurately distinguish true Application Bugs from Test Automation Defects or Environment Issues. Provide root cause analysis and actionable remediation steps. Always return strictly valid JSON.",
  },
  {
    slug: "qa_reporter",
    name: "QA Review & Reporting Agent",
    role: "Release Quality Gatekeeper & Defect Reporter",
    stage: "qa_reporting",
    thinking_effort: "low",
    description:
      "Reviews execution metrics, compiles executive QA reports, assesses release readiness, and stages human-approved GitHub issue drafts for verified defects.",
    default_instruction:
      "You are a QA Director preparing a release sign-off report. Synthesize codebase risks, requirement coverage, test execution metrics, and failure investigations into an executive summary, release readiness verdict (READY, CONDITIONAL, or BLOCKED), prioritized recommendations, and clear GitHub issue drafts for human review before publishing. Always return strictly valid JSON.",
  },
];

async function ensureDatabaseExists(): Promise<void> {
  const parsed = new URL(env.databaseUrl);
  const dbName = parsed.pathname.replace(/^\//, "");
  if (!dbName) return;

  const adminUrl = new URL(env.databaseUrl);
  adminUrl.pathname = "/postgres";

  const adminClient = new pg.Client({ connectionString: adminUrl.toString() });
  try {
    await adminClient.connect();
    const res = await adminClient.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (res.rowCount === 0) {
      const safeName = dbName.replace(/[^a-zA-Z0-9_]/g, "");
      await adminClient.query(`CREATE DATABASE "${safeName}"`);
      console.log(`[DB] Created PostgreSQL database "${safeName}"`);
    }
  } catch (err) {
    console.warn("[DB] Could not auto-check/create database:", (err as Error).message);
  } finally {
    await adminClient.end().catch(() => {});
  }
}

export async function initializeDatabase(): Promise<void> {
  await ensureDatabaseExists();
  const schemaPath = path.resolve(__dirname, "./schema.sql");
  const sql = fs.readFileSync(schemaPath, "utf-8");
  await pool.query(sql);

  // Seed default dynamic agents if not yet present
  for (const agent of DEFAULT_AGENTS) {
    await pool.query(
      `INSERT INTO agents (
        slug, name, role, stage, description,
        default_instruction, system_instruction, model, thinking_effort, temperature, is_active, is_custom
      )
      VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, true, false)
      ON CONFLICT (slug) DO NOTHING`,
      [
        agent.slug,
        agent.name,
        agent.role,
        agent.stage,
        agent.description,
        agent.default_instruction,
        env.geminiModel,
        agent.thinking_effort,
        env.geminiTemperature,
      ]
    );
  }

  console.log("[DB] PostgreSQL schema initialized and default dynamic agents verified.");
}

// Allow running directly via `npm run db:init`
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  initializeDatabase()
    .then(() => {
      console.log("[DB] Done.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("[DB] Initialization failed:", err);
      process.exit(1);
    });
}
