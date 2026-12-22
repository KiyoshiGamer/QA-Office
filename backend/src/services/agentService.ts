import { v4 as uuidv4 } from "uuid";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import type {
  AgentInstructionRevision,
  AgentInstructionRule,
  AgentStage,
  DynamicAgent,
} from "../types/index.js";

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
    temperature: Number(row.temperature ?? env.geminiTemperature),
    is_active: Boolean(row.is_active),
    is_custom: Boolean(row.is_custom),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export async function listAgents(): Promise<DynamicAgent[]> {
  const { rows } = await pool.query(
    `SELECT * FROM agents
     ORDER BY is_custom ASC,
       CASE stage
         WHEN 'codebase_scan' THEN 1
         WHEN 'test_planning' THEN 2
         WHEN 'test_automation' THEN 3
         WHEN 'execution_review' THEN 4
         WHEN 'qa_reporting' THEN 5
         ELSE 6
       END,
       created_at ASC`
  );
  return rows.map(mapRow);
}

export async function getAgentById(id: string): Promise<DynamicAgent | null> {
  const { rows } = await pool.query("SELECT * FROM agents WHERE id = $1", [id]);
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
  temperature: number;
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
    temperature: primary?.temperature ?? env.geminiTemperature,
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
      model, temperature, is_active, is_custom
    )
    VALUES ($1, $2, $3, $4, $5, $6, $6, $7::jsonb, $8, $9, true, true)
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
    temperature?: number;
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
         temperature = $10,
         is_active = $11,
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
      patch.temperature ?? existing.temperature,
      patch.is_active ?? existing.is_active,
    ]
  );

  return rows[0] ? mapRow(rows[0]) : null;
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
