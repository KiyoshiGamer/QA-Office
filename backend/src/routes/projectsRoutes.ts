import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { env } from "../config/env.js";
import { resolveExistingSuiteDir } from "../services/playwrightScaffoldService.js";
import { pool } from "../db/pool.js";
import {
  addRequirementDocument,
  approveStagedGitHubIssue,
  createProject,
  deleteProject,
  deleteRequirementDocument,
  getProjectBundle,
  listProjects,
  moveKanbanTicket,
  retryKanbanTicket,
  updateProject,
} from "../services/projectService.js";
import {
  approveAndResumePipeline,
  runFullQAPipeline,
  runStep2CodebaseScan,
  runStep4GenerateTestCases,
  runStep5GenerateAutomationScripts,
  runStep6PopulateKanbanBoard,
  runStep7ExecuteReviewAndReport,
} from "../orchestrator/pipelineOrchestrator.js";
import { publishApprovedGitHubIssue } from "../services/githubService.js";
import { syncAutomationToGitHub } from "../services/gitSyncService.js";
import { getProjectById } from "../services/projectService.js";
import {
  createTestCase,
  deleteTestCase,
  exportTestCasesCsv,
  importTestCasesCsv,
  listTestCases,
  updateTestCase,
} from "../services/testCaseService.js";
import {
  listProjectApprovals,
  resolveApprovalRequest,
} from "../services/approvalService.js";
import {
  approveAndCreateExternalIssue,
  getExternalRunDetail,
  getPlaywrightIntegration,
  listExternalRuns,
  rejectExternalIssue,
  resolveExternalArtifactPath,
  rotatePlaywrightIntegrationToken,
  updatePlaywrightIntegration,
} from "../services/externalRunsService.js";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max upload
});

const createProjectSchema = z.object({
  name: z.string().min(2).max(160),
  source_type: z.enum(["github", "local_path", "inline_files"]).default("github"),
  repo_url: z.string().optional().nullable(),
  branch: z.string().default("main"),
  local_path: z.string().optional().nullable(),
  target_base_url: z.string().default("http://localhost:3000"),
  settings: z.record(z.string(), z.unknown()).optional(),
  inline_files: z
    .array(
      z.object({
        path: z.string().min(1),
        content: z.string(),
      })
    )
    .optional(),
});

// List all projects
router.get("/", async (_req, res, next) => {
  try {
    const projects = await listProjects();
    res.json({ projects });
  } catch (err) {
    next(err);
  }
});

// Step 1: Connect project repository
router.post("/", async (req, res, next) => {
  try {
    const parsed = createProjectSchema.parse(req.body);
    const project = await createProject(parsed);
    res.status(201).json({ project });
  } catch (err) {
    next(err);
  }
});

// Full project workspace bundle
router.get("/:id", async (req, res, next) => {
  try {
    const bundle = await getProjectBundle(req.params.id);
    if (!bundle) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json(bundle);
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const updateSchema = z.object({
      name: z.string().min(2).max(160).optional(),
      source_type: z.enum(["github", "local_path", "inline_files"]).optional(),
      repo_url: z.string().nullable().optional(),
      branch: z.string().min(1).max(120).optional(),
      local_path: z.string().nullable().optional(),
      target_base_url: z.string().min(1).max(500).optional(),
      settings: z.record(z.string(), z.unknown()).optional(),
    });
    const parsed = updateSchema.parse(req.body);
    const project = await updateProject(req.params.id, parsed);
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ project });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const ok = await deleteProject(req.params.id);
    if (!ok) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// Step 2: AI scans the entire codebase
router.post("/:id/scan", async (req, res, next) => {
  try {
    const scan = await runStep2CodebaseScan(req.params.id);
    res.json({ scan });
  } catch (err) {
    next(err);
  }
});

// Step 3: Upload requirements document (supports multipart file upload OR raw JSON)
router.post("/:id/requirements", upload.single("file"), async (req, res, next) => {
  try {
    const uploadedFile = req.file;
    let content = typeof req.body.content === "string" ? req.body.content : "";
    let fileName: string | null = null;
    let mimeType: string | null = null;

    if (uploadedFile) {
      fileName = uploadedFile.originalname;
      mimeType = uploadedFile.mimetype;
      const decoded = uploadedFile.buffer.toString("utf-8");
      content = content.trim() ? `${content}\n\n${decoded}` : decoded;
    }

    if (!content.trim()) {
      res.status(400).json({ error: "Please provide requirements text or upload a document file." });
      return;
    }

    const title =
      (typeof req.body.title === "string" && req.body.title.trim()) ||
      fileName ||
      "Requirements Specification";
    const docType = typeof req.body.doc_type === "string" ? req.body.doc_type : "SRS";

    const document = await addRequirementDocument(String(req.params.id), {
      title,
      doc_type: docType,
      file_name: fileName,
      mime_type: mimeType,
      content,
    });

    res.status(201).json({ document });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id/requirements/:docId", async (req, res, next) => {
  try {
    const deleted = await deleteRequirementDocument(req.params.id, req.params.docId);
    if (!deleted) {
      res.status(404).json({ error: "Requirement document not found" });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// Test Cases CRUD + Module/Task Filtering + CSV Import/Export
router.get("/:id/test-cases", async (req, res, next) => {
  try {
    const moduleFilter =
      typeof req.query.module === "string" && req.query.module.trim()
        ? req.query.module.trim()
        : undefined;
    const taskFilter =
      typeof req.query.taskId === "string" && req.query.taskId.trim()
        ? req.query.taskId.trim()
        : undefined;
    const result = await listTestCases(req.params.id, moduleFilter, taskFilter);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post("/:id/test-cases", async (req, res, next) => {
  try {
    const tcSchema = z.object({
      code: z.string().optional(),
      parent_task_id: z.string().uuid().optional().nullable(),
      module_name: z.string().min(1).default("General"),
      title: z.string().min(1),
      description: z.string().optional(),
      priority: z.enum(["Critical", "High", "Medium", "Low"]).optional(),
      preconditions: z.array(z.string()).optional(),
      steps: z.array(z.string()).optional(),
      test_data: z.string().optional(),
      expected_result: z.string().min(1),
      actual_result: z.string().optional(),
      coverage_area: z.string().optional(),
      status: z.string().optional(),
      notes_bug_id: z.string().optional(),
    });
    const parsed = tcSchema.parse(req.body);
    const testCase = await createTestCase(req.params.id, parsed);
    res.status(201).json({ testCase });
  } catch (err) {
    next(err);
  }
});

router.patch("/:id/test-cases/:tcId", async (req, res, next) => {
  try {
    const testCase = await updateTestCase(req.params.id, req.params.tcId, req.body);
    if (!testCase) {
      res.status(404).json({ error: "Test case not found" });
      return;
    }
    res.json({ testCase });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id/test-cases/:tcId", async (req, res, next) => {
  try {
    const deleted = await deleteTestCase(req.params.id, req.params.tcId);
    if (!deleted) {
      res.status(404).json({ error: "Test case not found" });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

router.get("/:id/test-cases/export.csv", async (req, res, next) => {
  try {
    const moduleFilter =
      typeof req.query.module === "string" && req.query.module.trim()
        ? req.query.module.trim()
        : undefined;
    const taskFilter =
      typeof req.query.taskId === "string" && req.query.taskId.trim()
        ? req.query.taskId.trim()
        : undefined;
    const csv = await exportTestCasesCsv(req.params.id, moduleFilter, taskFilter);
    const safeSuffix = moduleFilter
      ? `-${moduleFilter.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
      : "";
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="test-cases${safeSuffix}.csv"`
    );
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

router.post("/:id/test-cases/import.csv", upload.single("file"), async (req, res, next) => {
  try {
    const csvText = req.file
      ? req.file.buffer.toString("utf-8")
      : typeof req.body?.csv === "string"
      ? req.body.csv
      : "";
    if (!csvText.trim()) {
      res.status(400).json({ error: "Upload a .csv file or provide csv content." });
      return;
    }
    const imported = await importTestCasesCsv(String(req.params.id), csvText);
    res.status(201).json({ importedCount: imported.length, testCases: imported });
  } catch (err) {
    next(err);
  }
});

// Step 4: Generate test cases (optional module_name to target one module)
router.post("/:id/test-cases/generate", async (req, res, next) => {
  try {
    const moduleName =
      typeof req.body?.module_name === "string" ? req.body.module_name.trim() : undefined;
    const append = Boolean(req.body?.append);
    const testCases = await runStep4GenerateTestCases(req.params.id, { moduleName, append });
    res.json({ testCases });
  } catch (err) {
    next(err);
  }
});

// Step 5: Generate E2E automation scripts (optional module_name)
router.post("/:id/scripts/generate", async (req, res, next) => {
  try {
    const moduleName =
      typeof req.body?.module_name === "string" ? req.body.module_name.trim() : undefined;
    const taskKey =
      typeof req.body?.task_key === "string" ? req.body.task_key.trim() : undefined;
    const branchName =
      typeof req.body?.branch_name === "string" ? req.body.branch_name.trim() : undefined;
    const outputTarget =
      req.body?.output_target === "github" || req.body?.output_target === "local_path"
        ? req.body.output_target
        : undefined;
    const scripts = await runStep5GenerateAutomationScripts(req.params.id, undefined, {
      moduleName,
      taskKey,
      branchName,
      outputTarget,
    });
    res.json({ scripts });
  } catch (err) {
    next(err);
  }
});

// Smart GitHub branch, commit & push for qa-automation/
router.post("/:id/git/sync", async (req, res, next) => {
  try {
    const project = await getProjectById(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const moduleName =
      typeof req.body?.module_name === "string" ? req.body.module_name.trim() : undefined;
    const taskKey =
      typeof req.body?.task_key === "string" ? req.body.task_key.trim() : undefined;
    const branchName =
      typeof req.body?.branch_name === "string" ? req.body.branch_name.trim() : undefined;
    const commitMessage =
      typeof req.body?.commit_message === "string" ? req.body.commit_message.trim() : undefined;

    const gitSync = await syncAutomationToGitHub(project, {
      moduleName,
      taskKey,
      branchName,
      commitMessage,
    });
    await runStep6PopulateKanbanBoard(req.params.id, { preserveProjectStep: true, gitSync });
    res.json({ gitSync });
  } catch (err) {
    next(err);
  }
});

// Step 6: Populate Kanban board
router.post("/:id/kanban/populate", async (req, res, next) => {
  try {
    const tickets = await runStep6PopulateKanbanBoard(req.params.id);
    res.json({ tickets });
  } catch (err) {
    next(err);
  }
});

// Move Kanban ticket across task-status columns
router.patch("/:id/kanban/:ticketId", async (req, res, next) => {
  try {
    const schema = z.object({
      column_id: z.enum(["todo", "in_progress", "done", "failed"]),
    });
    const parsed = schema.parse(req.body);
    const ticket = await moveKanbanTicket(req.params.id, req.params.ticketId, parsed.column_id);
    if (!ticket) {
      res.status(404).json({ error: "Ticket not found" });
      return;
    }
    res.json({ ticket });
  } catch (err) {
    next(err);
  }
});

// Retry a Failed Kanban ticket (moves it back to To Do and preserves history)
router.post("/:id/kanban/:ticketId/retry", async (req, res, next) => {
  try {
    const ticket = await retryKanbanTicket(req.params.id, req.params.ticketId);
    if (!ticket) {
      res.status(404).json({ error: "Ticket not found" });
      return;
    }
    res.json({ ticket });
  } catch (err) {
    next(err);
  }
});

// Step 7: Execute, review, and report
router.post("/:id/execute", async (req, res, next) => {
  try {
    const maxRetries =
      typeof req.body?.max_retries === "number" ? req.body.max_retries : undefined;
    const output = await runStep7ExecuteReviewAndReport(req.params.id, { maxRetries });
    res.json(output);
  } catch (err) {
    next(err);
  }
});

// Approve / reject staged GitHub issue draft (human-in-the-loop)
router.patch("/:id/reports/:reportId/issues/:issueId", async (req, res, next) => {
  try {
    const schema = z.object({ approved: z.boolean() });
    const parsed = schema.parse(req.body);
    const report = await approveStagedGitHubIssue(
      req.params.id,
      req.params.reportId,
      req.params.issueId,
      parsed.approved
    );
    if (!report) {
      res.status(404).json({ error: "QA report not found" });
      return;
    }
    res.json({ report });
  } catch (err) {
    next(err);
  }
});

// Publish human-approved GitHub issue via GitHub REST API
router.post("/:id/reports/:reportId/issues/:issueId/publish", async (req, res, next) => {
  try {
    const overrideToken =
      typeof req.body?.github_token === "string" ? req.body.github_token : undefined;
    const result = await publishApprovedGitHubIssue(
      req.params.id,
      req.params.reportId,
      req.params.issueId,
      overrideToken
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Test run history & trend diffs
router.get("/:id/runs", async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM test_runs WHERE project_id = $1 ORDER BY created_at DESC LIMIT 20",
      [req.params.id]
    );
    res.json({ runs: rows });
  } catch (err) {
    next(err);
  }
});

// Serve Playwright screenshot / trace artifacts safely
router.get("/:id/artifact", (req, res) => {
  const rel = typeof req.query.path === "string" ? req.query.path : "";
  if (!rel || rel.includes("..")) {
    res.status(400).json({ error: "Invalid artifact path" });
    return;
  }
  const baseDir = path.resolve(resolveExistingSuiteDir(req.params.id));
  const fullPath = path.resolve(baseDir, rel);
  if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: "Artifact not found" });
    return;
  }
  res.sendFile(fullPath);
});

// Human Review & Approval Requests
router.get("/:id/approvals", async (req, res, next) => {
  try {
    const approvals = await listProjectApprovals(req.params.id);
    res.json({ approvals });
  } catch (err) {
    next(err);
  }
});

router.patch("/:id/approvals/:approvalId", async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.enum(["APPROVED", "REJECTED"]),
      reviewer_note: z.string().max(500).optional(),
    });
    const parsed = schema.parse(req.body);
    const approval = await resolveApprovalRequest(
      req.params.id,
      req.params.approvalId,
      parsed.status,
      parsed.reviewer_note || ""
    );
    if (!approval) {
      res.status(404).json({ error: "Approval request not found" });
      return;
    }
    res.json({ approval });
  } catch (err) {
    next(err);
  }
});

// Approve pending gate and resume pipeline from the next stage
router.post("/:id/approvals/:approvalId/approve-and-resume", async (req, res, next) => {
  try {
    const note = typeof req.body?.reviewer_note === "string" ? req.body.reviewer_note : "";
    const result = await approveAndResumePipeline(req.params.id, req.params.approvalId, note);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// One-click full pipeline (Steps 2 -> 4 -> 5 -> 6 -> 7)
router.post("/:id/run-pipeline", async (req, res, next) => {
  try {
    const result = await runFullQAPipeline(req.params.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// EXTERNAL PLAYWRIGHT INTEGRATION SETTINGS & RUNS
// ============================================================================

router.get("/:id/playwright-integration", async (req, res, next) => {
  try {
    const config = await getPlaywrightIntegration(req.params.id);
    if (!config) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ integration: config });
  } catch (err) {
    next(err);
  }
});

router.put("/:id/playwright-integration", async (req, res, next) => {
  try {
    const schema = z.object({
      enabled: z.boolean().optional(),
      github_repo: z.string().max(300).nullable().optional(),
      github_token: z.string().max(300).nullable().optional(),
      auto_create_issues: z.boolean().optional(),
      require_manual_approval: z.boolean().optional(),
    });
    const parsed = schema.parse(req.body);
    const config = await updatePlaywrightIntegration(req.params.id, parsed);
    if (!config) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ integration: config });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/playwright-integration/token", async (req, res, next) => {
  try {
    const rotated = await rotatePlaywrightIntegrationToken(req.params.id);
    if (!rotated) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.status(201).json({
      integration: rotated.config,
      token: rotated.token,
    });
  } catch (err) {
    next(err);
  }
});

router.get("/:id/external-runs", async (req, res, next) => {
  try {
    const data = await listExternalRuns(req.params.id);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get("/:id/external-runs/:runId", async (req, res, next) => {
  try {
    const detail = await getExternalRunDetail(req.params.id, req.params.runId);
    if (!detail) {
      res.status(404).json({ error: "External test run not found" });
      return;
    }
    res.json(detail);
  } catch (err) {
    next(err);
  }
});

router.get("/:id/external-runs/:runId/artifacts/:fileName", (req, res) => {
  const fullPath = resolveExternalArtifactPath(
    req.params.id,
    req.params.runId,
    req.params.fileName
  );
  if (!fullPath) {
    res.status(404).json({ error: "Artifact not found" });
    return;
  }
  res.sendFile(fullPath);
});

router.post("/:id/external-runs/:runId/results/:resultId/issue/approve", async (req, res, next) => {
  try {
    const overrideToken =
      typeof req.body?.github_token === "string" ? req.body.github_token : undefined;
    const outcome = await approveAndCreateExternalIssue(
      req.params.id,
      req.params.runId,
      req.params.resultId,
      overrideToken
    );
    res.json(outcome);
  } catch (err) {
    next(err);
  }
});

router.post("/:id/external-runs/:runId/results/:resultId/issue/reject", async (req, res, next) => {
  try {
    const result = await rejectExternalIssue(
      req.params.id,
      req.params.runId,
      req.params.resultId
    );
    if (!result) {
      res.status(404).json({ error: "External test result not found" });
      return;
    }
    res.json({ result });
  } catch (err) {
    next(err);
  }
});

export default router;
