import { pool } from "../db/pool.js";
import type { OrchestratorClientId } from "../types/index.js";

export interface SystemGuardrailSettings {
  global_ai_paused: boolean;
  global_daily_token_cap: number;
  orchestrator_client: OrchestratorClientId;
  updated_at: string;
}

function normalizeOrchestratorClient(value: unknown): OrchestratorClientId {
  if (
    value === "antigravity" ||
    value === "claude_code" ||
    value === "codex_cli" ||
    value === "gemini_api" ||
    value === "ollama"
  ) {
    return value;
  }
  return "antigravity";
}

export async function getSystemGuardrails(): Promise<SystemGuardrailSettings> {
  const { rows } = await pool.query(
    "SELECT global_ai_paused, global_daily_token_cap, orchestrator_client, updated_at FROM system_settings WHERE key = 'default'"
  );
  if (!rows[0]) {
    return {
      global_ai_paused: false,
      global_daily_token_cap: 1000000,
      orchestrator_client: "antigravity",
      updated_at: new Date().toISOString(),
    };
  }
  return {
    global_ai_paused: Boolean(rows[0].global_ai_paused),
    global_daily_token_cap: Number(rows[0].global_daily_token_cap ?? 1000000),
    orchestrator_client: normalizeOrchestratorClient(rows[0].orchestrator_client),
    updated_at: String(rows[0].updated_at),
  };
}

export async function updateSystemGuardrails(patch: {
  global_ai_paused?: boolean;
  global_daily_token_cap?: number;
  orchestrator_client?: OrchestratorClientId;
}): Promise<SystemGuardrailSettings> {
  const cur = await getSystemGuardrails();
  const nextPaused =
    patch.global_ai_paused !== undefined ? patch.global_ai_paused : cur.global_ai_paused;
  const nextCap =
    patch.global_daily_token_cap !== undefined
      ? patch.global_daily_token_cap
      : cur.global_daily_token_cap;
  const nextClient =
    patch.orchestrator_client !== undefined
      ? normalizeOrchestratorClient(patch.orchestrator_client)
      : cur.orchestrator_client;

  const { rows } = await pool.query(
    `INSERT INTO system_settings (key, global_ai_paused, global_daily_token_cap, orchestrator_client, updated_at)
     VALUES ('default', $1, $2, $3, NOW())
     ON CONFLICT (key) DO UPDATE
     SET global_ai_paused = EXCLUDED.global_ai_paused,
         global_daily_token_cap = EXCLUDED.global_daily_token_cap,
         orchestrator_client = EXCLUDED.orchestrator_client,
         updated_at = NOW()
     RETURNING global_ai_paused, global_daily_token_cap, orchestrator_client, updated_at`,
    [nextPaused, nextCap, nextClient]
  );

  return {
    global_ai_paused: Boolean(rows[0].global_ai_paused),
    global_daily_token_cap: Number(rows[0].global_daily_token_cap),
    orchestrator_client: normalizeOrchestratorClient(rows[0].orchestrator_client),
    updated_at: String(rows[0].updated_at),
  };
}

export async function getGlobalTokensUsedToday(): Promise<number> {
  const { rows } = await pool.query(
    "SELECT COALESCE(SUM(total_tokens), 0)::int AS used FROM token_usage_logs WHERE created_at >= CURRENT_DATE"
  );
  return Number(rows[0]?.used ?? 0);
}

// Conservative blended estimate ($0.30 / 1M tokens for Flash-class models)
function estimateUsd(totalTokens: number): number {
  return Number(((totalTokens / 1_000_000) * 0.3).toFixed(4));
}

export async function getUsageSummary() {
  const [settings, todayRes, sevenDayRes, byAgentRes, byProjectRes] = await Promise.all([
    getSystemGuardrails(),
    pool.query(
      `SELECT COALESCE(SUM(prompt_tokens), 0)::int AS prompt_tokens,
              COALESCE(SUM(completion_tokens), 0)::int AS completion_tokens,
              COALESCE(SUM(total_tokens), 0)::int AS total_tokens,
              COUNT(*)::int AS calls
       FROM token_usage_logs
       WHERE created_at >= CURRENT_DATE`
    ),
    pool.query(
      `SELECT COALESCE(SUM(total_tokens), 0)::int AS total_tokens,
              COUNT(*)::int AS calls
       FROM token_usage_logs
       WHERE created_at >= CURRENT_DATE - INTERVAL '7 days'`
    ),
    pool.query(
      `SELECT agent_slug,
              COALESCE(SUM(total_tokens), 0)::int AS total_tokens,
              COUNT(*)::int AS calls
       FROM token_usage_logs
       WHERE created_at >= CURRENT_DATE - INTERVAL '7 days'
       GROUP BY agent_slug
       ORDER BY total_tokens DESC`
    ),
    pool.query(
      `SELECT COALESCE(p.name, 'Unscoped') AS project_name,
              t.project_id,
              COALESCE(SUM(t.total_tokens), 0)::int AS total_tokens,
              COUNT(*)::int AS calls
       FROM token_usage_logs t
       LEFT JOIN projects p ON p.id = t.project_id
       WHERE t.created_at >= CURRENT_DATE - INTERVAL '7 days'
       GROUP BY t.project_id, p.name
       ORDER BY total_tokens DESC`
    ),
  ]);

  const todayTokens = Number(todayRes.rows[0]?.total_tokens ?? 0);
  const weekTokens = Number(sevenDayRes.rows[0]?.total_tokens ?? 0);

  return {
    settings,
    today: {
      promptTokens: Number(todayRes.rows[0]?.prompt_tokens ?? 0),
      completionTokens: Number(todayRes.rows[0]?.completion_tokens ?? 0),
      totalTokens: todayTokens,
      calls: Number(todayRes.rows[0]?.calls ?? 0),
      estimatedUsd: estimateUsd(todayTokens),
    },
    last7Days: {
      totalTokens: weekTokens,
      calls: Number(sevenDayRes.rows[0]?.calls ?? 0),
      estimatedUsd: estimateUsd(weekTokens),
    },
    byAgent: byAgentRes.rows.map((r) => ({
      agentSlug: String(r.agent_slug),
      totalTokens: Number(r.total_tokens),
      calls: Number(r.calls),
      estimatedUsd: estimateUsd(Number(r.total_tokens)),
    })),
    byProject: byProjectRes.rows.map((r) => ({
      projectId: r.project_id ? String(r.project_id) : null,
      projectName: String(r.project_name),
      totalTokens: Number(r.total_tokens),
      calls: Number(r.calls),
      estimatedUsd: estimateUsd(Number(r.total_tokens)),
    })),
  };
}
