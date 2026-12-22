import { Router } from "express";
import { z } from "zod";
import {
  addAgentInstructionRule,
  createCustomAgent,
  deleteAgentInstructionRule,
  deleteCustomAgent,
  getAgentById,
  listAgents,
  resetAgentDailyUsage,
  resetAgentInstructions,
  updateAgent,
  updateAgentInstructionRule,
} from "../services/agentService.js";

const router = Router();

const stageEnum = z.enum([
  "codebase_scan",
  "test_planning",
  "test_automation",
  "execution_review",
  "qa_reporting",
  "custom",
]);

const thinkingEffortEnum = z.enum(["low", "medium", "high"]);

const createAgentSchema = z.object({
  name: z.string().min(2).max(120),
  role: z.string().min(2).max(160),
  stage: stageEnum,
  description: z.string().min(2).max(600),
  system_instruction: z.string().min(10),
  model: z.string().optional(),
  thinking_effort: thinkingEffortEnum.optional(),
  temperature: z.number().min(0).max(2).optional(),
});

const updateAgentSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  role: z.string().min(2).max(160).optional(),
  stage: stageEnum.optional(),
  description: z.string().min(2).max(600).optional(),
  system_instruction: z.string().min(5).optional(),
  model: z.string().optional(),
  thinking_effort: thinkingEffortEnum.optional(),
  temperature: z.number().min(0).max(2).optional(),
  max_output_tokens: z.number().int().min(256).max(65536).optional(),
  max_input_chars: z.number().int().min(2000).max(200000).optional(),
  max_retries: z.number().int().min(0).max(5).optional(),
  timeout_ms: z.number().int().min(5000).max(180000).optional(),
  daily_token_budget: z.number().int().min(0).max(10000000).optional(),
  require_human_review: z.boolean().optional(),
  require_human_approval: z.boolean().optional(),
  allow_auto_repair: z.boolean().optional(),
  stop_on_failure: z.boolean().optional(),
  is_active: z.boolean().optional(),
  revision_note: z.string().max(240).optional(),
});

const instructionRuleSchema = z.object({
  title: z.string().min(2).max(120),
  content: z.string().min(3).max(4000),
  enabled: z.boolean().optional(),
});

router.get("/", async (_req, res, next) => {
  try {
    const agents = await listAgents();
    res.json({ agents });
  } catch (err) {
    next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const agent = await getAgentById(req.params.id);
    if (!agent) {
      res.status(404).json({ error: "Agent not found" });
      return;
    }
    res.json({ agent });
  } catch (err) {
    next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = createAgentSchema.parse(req.body);
    const agent = await createCustomAgent(parsed);
    res.status(201).json({ agent });
  } catch (err) {
    next(err);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    const parsed = updateAgentSchema.parse(req.body);
    const updated = await updateAgent(req.params.id, parsed);
    if (!updated) {
      res.status(404).json({ error: "Agent not found" });
      return;
    }
    res.json({ agent: updated });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/instructions", async (req, res, next) => {
  try {
    const parsed = instructionRuleSchema.parse(req.body);
    const updated = await addAgentInstructionRule(req.params.id, parsed);
    if (!updated) {
      res.status(404).json({ error: "Agent not found" });
      return;
    }
    res.status(201).json({ agent: updated });
  } catch (err) {
    next(err);
  }
});

router.patch("/:id/instructions/:ruleId", async (req, res, next) => {
  try {
    const patchSchema = z.object({
      title: z.string().min(2).max(120).optional(),
      content: z.string().min(3).max(4000).optional(),
      enabled: z.boolean().optional(),
    });
    const parsed = patchSchema.parse(req.body);
    const updated = await updateAgentInstructionRule(req.params.id, req.params.ruleId, parsed);
    if (!updated) {
      res.status(404).json({ error: "Agent not found" });
      return;
    }
    res.json({ agent: updated });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id/instructions/:ruleId", async (req, res, next) => {
  try {
    const updated = await deleteAgentInstructionRule(req.params.id, req.params.ruleId);
    if (!updated) {
      res.status(404).json({ error: "Agent not found" });
      return;
    }
    res.json({ agent: updated });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/reset", async (req, res, next) => {
  try {
    const updated = await resetAgentInstructions(req.params.id);
    if (!updated) {
      res.status(404).json({ error: "Agent not found" });
      return;
    }
    res.json({ agent: updated });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/reset-usage", async (req, res, next) => {
  try {
    const updated = await resetAgentDailyUsage(req.params.id);
    if (!updated) {
      res.status(404).json({ error: "Agent not found" });
      return;
    }
    res.json({ agent: updated });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const deleted = await deleteCustomAgent(req.params.id);
    if (!deleted) {
      res.status(400).json({ error: "Only custom agents can be deleted, or agent not found" });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
