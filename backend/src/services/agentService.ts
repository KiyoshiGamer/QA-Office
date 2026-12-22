import { v4 as uuidv4 } from "uuid";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import type {
  AgentInstructionRevision,
  AgentInstructionRule,
  AgentStage,
  DynamicAgent,
  ThinkingEffort,
} from "../types/index.js";

function normalizeThinkingEffort(value: unknown): ThinkingEffort {
  if (value === "low" || value === "medium" || value === "high") return value;
  return "medium";
}

function mapRow(row: Record<string, unknown>): DynamicAgent {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    role: String(row.role),
    stage: row.stage as AgentStage,
    description: String(row.description),
    default_instruction: String(row.default_instruction),
    system_instruction: String(row.system_instruction),
    additional_instructions: Array.isArray(row.additional_instructions)
      ? (row.additional_instructions as AgentInstructionRule[])
      : [],
    instruction_history: Array.isArray(row.instruction_history)
      ? (row.instruction_history as AgentInstructionRevision[])
      : [],
    model: String(row.model || env.geminiModel),
    thinking_effort: normalizeThinkingEffort(row.thinking_effort),
    temperature: Number(row.temperature ?? env.geminiTemperature),
    max_output_tokens: Number(row.max_output_tokens ?? 4096),
    max_input_chars: Number(row.max_input_chars ?? 32000),
    max_retries: Number(row.max_retries ?? 2),
    timeout_ms: Number(row.timeout_ms ?? 45000),
    daily_token_budget: Number(row.daily_token_budget ?? 200000),
    tokens_used_today: row.tokens_used_today !== undefined ? Number(row.tokens_used_today) : 0,
    require_human_review: Boolean(row.require_human_review),
    require_human_approval: Boolean(row.require_human_approval),
    allow_auto_repair: row.allow_auto_repair !== undefined ? Boolean(row.allow_auto_repair) : true,
    stop_on_failure: Boolean(row.stop_on_failure),
    is_active: Boolean(row.is_active),
    is_custom: Boolean(row.is_custom),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export async function listAgents(): Promise<DynamicAgent[]> {
  const { rows } = await pool.query(
    `SELECT a.*,
       COALESCE((
         SELECT SUM(t.total_tokens)::int
         FROM token_usage_logs t
         WHERE t.agent_id = a.id AND t.created_at >= CURRENT_DATE
       ), 0) AS tokens_used_today
     FROM agents a
     ORDER BY a.is_custom ASC,
       CASE a.stage
         WHEN 'codebase_scan' THEN 1
         WHEN 'test_planning' THEN 2
         WHEN 'test_automation' THEN 3
         WHEN 'execution_review' THEN 4
         WHEN 'qa_reporting' THEN 5
         ELSE 6
       END,
       a.created_at ASC`
  );
  return rows.map(mapRow);
}

export async function getAgentById(id: string): Promise<DynamicAgent | null> {
  const { rows } = await pool.query(
    `SELECT a.*,
       COALESCE((
         SELECT SUM(t.total_tokens)::int
         FROM token_usage_logs t
         WHERE t.agent_id = a.id AND t.created_at >= CURRENT_DATE
       ), 0) AS tokens_used_today
     FROM agents a WHERE a.id = $1`,
    [id]
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function getAgentBySlug(slug: string): Promise<DynamicAgent | null> {
  const { rows } = await pool.query("SELECT * FROM agents WHERE slug = $1", [slug]);
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function getActiveAgentsForStage(stage: AgentStage): Promise<DynamicAgent[]> {
  const { rows } = await pool.query(
    "SELECT * FROM agents WHERE stage = $1 AND is_active = true ORDER BY is_custom ASC, created_at ASC",
    [stage]
  );
  return rows.map(mapRow);
}

/**
 * Compiles the effective system prompt for a workflow stage by merging:
 * 1. The primary stage agent's base `system_instruction`
 * 2. Every enabled rule in its `additional_instructions`
 * 3. Any active custom agents assigned to the same stage
 */
export async function composeStageInstructions(
  primarySlug: string,
  stage: AgentStage
): Promise<{
  primaryAgent: DynamicAgent | null;
  effectiveInstruction: string;
  model: string;
  thinkingEffort: ThinkingEffort;
  temperature: number;
  guardrails: {
    maxOutputTokens: number;
    maxInputChars: number;
    maxRetries: number;
    timeoutMs: number;
    dailyTokenBudget: number;
    requireHumanReview: boolean;
    requireHumanApproval: boolean;
    allowAutoRepair: boolean;
    stopOnFailure: boolean;
  };
  contributingAgents: string[];
}> {
  const stageAgents = await getActiveAgentsForStage(stage);
  const primary =
    stageAgents.find((a) => a.slug === primarySlug) ||
    (await getAgentBySlug(primarySlug)) ||
    stageAgents[0] ||
    null;

  const sections: string[] = [];
  const contributingAgents: string[] = [];

  const appendAgent = (agent: DynamicAgent, isPrimary: boolean) => {
    contributingAgents.push(agent.name);
    sections.push(
      isPrimary
        ? `### Primary Agent: ${agent.name} (${agent.role})\n${agent.system_instruction}`
        : `### Collaborating Custom Agent: ${agent.name} (${agent.role})\n${agent.system_instruction}`
    );
    const activeRules = (agent.additional_instructions || []).filter((r) => r.enabled);
    if (activeRules.length > 0) {
      sections.push(
        `#### User-Defined Additional Instructions for ${agent.name}:\n` +
          activeRules
            .map((r, idx) => `${idx + 1}. [${r.title}] ${r.content}`)
            .join("\n")
      );
    }
  };

  if (primary) {
    appendAgent(primary, true);
  }

  for (const extra of stageAgents) {
    if (!primary || extra.id !== primary.id) {
      appendAgent(extra, false);
    }
  }

  return {
    primaryAgent: primary,
    effectiveInstruction: sections.join("\n\n"),
    model: primary?.model || env.geminiModel,
    thinkingEffort: primary?.thinking_effort || "medium",
    temperature: primary?.temperature ?? env.geminiTemperature,
    guardrails: {
      maxOutputTokens: primary?.max_output_tokens ?? 4096,
      maxInputChars: primary?.max_input_chars ?? 32000,
      maxRetries: primary?.max_retries ?? 2,
      timeoutMs: primary?.timeout_ms ?? 45000,
      dailyTokenBudget: primary?.daily_token_budget ?? 200000,
      requireHumanReview: primary?.require_human_review ?? false,
      requireHumanApproval: primary?.require_human_approval ?? false,
      allowAutoRepair: primary?.allow_auto_repair ?? true,
      stopOnFailure: primary?.stop_on_failure ?? false,
    },
    contributingAgents,
  };
}

export async function createCustomAgent(input: {
  name: string;
  role: string;
  stage: AgentStage;
  description: string;
  system_instruction: string;
  additional_instructions?: AgentInstructionRule[];
  model?: string;
  thinking_effort?: ThinkingEffort;
  temperature?: number;
}): Promise<DynamicAgent> {
  const baseSlug = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  const slug = `${baseSlug || "custom_agent"}_${uuidv4().slice(0, 6)}`;

  const { rows } = await pool.query(
    `INSERT INTO agents (
      slug, name, role, stage, description,
      default_instruction, system_instruction, additional_instructions,
      model, thinking_effort, temperature, is_active, is_custom
    )
    VALUES ($1, $2, $3, $4, $5, $6, $6, $7::jsonb, $8, $9, $10, true, true)
    RETURNING *`,
    [
      slug,
      input.name,
      input.role,
      input.stage,
      input.description,
      input.system_instruction,
      JSON.stringify(input.additional_instructions || []),
      input.model || env.geminiModel,
      normalizeThinkingEffort(input.thinking_effort),
      input.temperature ?? env.geminiTemperature,
    ]
  );

  return mapRow(rows[0]);
}

export async function updateAgent(
  id: string,
  patch: {
    name?: string;
    role?: string;
    stage?: AgentStage;
    description?: string;
    system_instruction?: string;
    additional_instructions?: AgentInstructionRule[];
    model?: string;
    thinking_effort?: ThinkingEffort;
    temperature?: number;
    max_output_tokens?: number;
    max_input_chars?: number;
    max_retries?: number;
    timeout_ms?: number;
    daily_token_budget?: number;
    require_human_review?: boolean;
    require_human_approval?: boolean;
    allow_auto_repair?: boolean;
    stop_on_failure?: boolean;
    is_active?: boolean;
    revision_note?: string;
  }
): Promise<DynamicAgent | null> {
  const existing = await getAgentById(id);
  if (!existing) return null;

  const instructionsChanged =
    (patch.system_instruction !== undefined &&
      patch.system_instruction !== existing.system_instruction) ||
    patch.additional_instructions !== undefined;

  let nextHistory = [...existing.instruction_history];
  if (instructionsChanged) {
    nextHistory = [
      {
        version: existing.instruction_history.length + 1,
        systemInstruction: existing.system_instruction,
        additionalInstructions: existing.additional_instructions,
        note: patch.revision_note || "Instruction revised by user",
        updatedAt: new Date().toISOString(),
      },
      ...nextHistory,
    ].slice(0, 20);
  }

  const { rows } = await pool.query(
    `UPDATE agents
     SET name = $2,
         role = $3,
         stage = $4,
         description = $5,
         system_instruction = $6,
         additional_instructions = $7::jsonb,
         instruction_history = $8::jsonb,
         model = $9,
         thinking_effort = $10,
         temperature = $11,
         is_active = $12,
         max_output_tokens = $13,
         max_input_chars = $14,
         max_retries = $15,
         timeout_ms = $16,
         daily_token_budget = $17,
         require_human_review = $18,
         require_human_approval = $19,
         allow_auto_repair = $20,
         stop_on_failure = $21,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [
      id,
      patch.name ?? existing.name,
      patch.role ?? existing.role,
      patch.stage ?? existing.stage,
      patch.description ?? existing.description,
      patch.system_instruction ?? existing.system_instruction,
      JSON.stringify(patch.additional_instructions ?? existing.additional_instructions),
      JSON.stringify(nextHistory),
      patch.model ?? existing.model,
      normalizeThinkingEffort(patch.thinking_effort ?? existing.thinking_effort),
      patch.temperature ?? existing.temperature,
      patch.is_active ?? existing.is_active,
      patch.max_output_tokens ?? existing.max_output_tokens,
      patch.max_input_chars ?? existing.max_input_chars,
      patch.max_retries ?? existing.max_retries,
      patch.timeout_ms ?? existing.timeout_ms,
      patch.daily_token_budget ?? existing.daily_token_budget,
      patch.require_human_review ?? existing.require_human_review,
      patch.require_human_approval ?? existing.require_human_approval,
      patch.allow_auto_repair ?? existing.allow_auto_repair,
      patch.stop_on_failure ?? existing.stop_on_failure,
    ]
  );

  return rows[0] ? await getAgentById(String(rows[0].id)) : null;
}

export async function resetAgentDailyUsage(agentId: string): Promise<DynamicAgent | null> {
  await pool.query(
    "DELETE FROM token_usage_logs WHERE agent_id = $1 AND created_at >= CURRENT_DATE",
    [agentId]
  );
  return getAgentById(agentId);
}

export async function addAgentInstructionRule(
  agentId: string,
  rule: { title: string; content: string; enabled?: boolean }
): Promise<DynamicAgent | null> {
  const existing = await getAgentById(agentId);
  if (!existing) return null;

  const newRule: AgentInstructionRule = {
    id: uuidv4(),
    title: rule.title.trim(),
    content: rule.content.trim(),
    enabled: rule.enabled ?? true,
    createdAt: new Date().toISOString(),
  };

  return updateAgent(agentId, {
    additional_instructions: [...existing.additional_instructions, newRule],
    revision_note: `Added instruction rule: ${newRule.title}`,
  });
}

export async function updateAgentInstructionRule(
  agentId: string,
  ruleId: string,
  patch: { title?: string; content?: string; enabled?: boolean }
): Promise<DynamicAgent | null> {
  const existing = await getAgentById(agentId);
  if (!existing) return null;

  const updatedRules = existing.additional_instructions.map((rule) =>
    rule.id === ruleId
      ? {
          ...rule,
          title: patch.title !== undefined ? patch.title.trim() : rule.title,
          content: patch.content !== undefined ? patch.content.trim() : rule.content,
          enabled: patch.enabled !== undefined ? patch.enabled : rule.enabled,
        }
      : rule
  );

  return updateAgent(agentId, {
    additional_instructions: updatedRules,
    revision_note: `Updated instruction rule ${ruleId.slice(0, 8)}`,
  });
}

export async function deleteAgentInstructionRule(
  agentId: string,
  ruleId: string
): Promise<DynamicAgent | null> {
  const existing = await getAgentById(agentId);
  if (!existing) return null;

  const filtered = existing.additional_instructions.filter((r) => r.id !== ruleId);
  return updateAgent(agentId, {
    additional_instructions: filtered,
    revision_note: `Removed instruction rule ${ruleId.slice(0, 8)}`,
  });
}

export async function resetAgentInstructions(agentId: string): Promise<DynamicAgent | null> {
  const existing = await getAgentById(agentId);
  if (!existing) return null;

  return updateAgent(agentId, {
    system_instruction: existing.default_instruction,
    additional_instructions: [],
    revision_note: "Reset instructions to default",
  });
}

export async function deleteCustomAgent(agentId: string): Promise<boolean> {
  const { rowCount } = await pool.query(
    "DELETE FROM agents WHERE id = $1 AND is_custom = true",
    [agentId]
  );
  return (rowCount ?? 0) > 0;
}
