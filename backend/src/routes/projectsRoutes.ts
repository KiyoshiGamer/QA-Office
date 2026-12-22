import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import {
  addRequirementDocument,
  approveStagedGitHubIssue,
  createProject,
  deleteProject,
  deleteRequirementDocument,
  getProjectBundle,
  listProjects,
  moveKanbanTicket,
} from "../services/projectService.js";
import {
  runFullQAPipeline,
  runStep2CodebaseScan,
  runStep4GenerateTestCases,
  runStep5GenerateAutomationScripts,
  runStep6PopulateKanbanBoard,
  runStep7ExecuteReviewAndReport,
} from "../orchestrator/pipelineOrchestrator.js";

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

// Step 4: Generate test cases
router.post("/:id/test-cases/generate", async (req, res, next) => {
  try {
    const testCases = await runStep4GenerateTestCases(req.params.id);
    res.json({ testCases });
  } catch (err) {
    next(err);
  }
});

// Step 5: Generate E2E automation scripts
router.post("/:id/scripts/generate", async (req, res, next) => {
  try {
    const scripts = await runStep5GenerateAutomationScripts(req.params.id);
    res.json({ scripts });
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

// Move Kanban ticket across columns
router.patch("/:id/kanban/:ticketId", async (req, res, next) => {
  try {
    const schema = z.object({
      column_id: z.enum(["codebase", "planning", "automation", "execution", "review"]),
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

// One-click full pipeline (Steps 2 -> 4 -> 5 -> 6 -> 7)
router.post("/:id/run-pipeline", async (req, res, next) => {
  try {
    const result = await runFullQAPipeline(req.params.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
