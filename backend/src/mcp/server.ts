import fs from "node:fs";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { pool } from "../db/pool.js";
import { listAgents } from "../services/agentService.js";
import { getSystemGuardrails } from "../services/usageService.js";
import { getProjectBundle, listProjects, updateProjectStep } from "../services/projectService.js";
import {
  PLAYWRIGHT_PROJECT_DIR_NAME,
  ensurePlaywrightProjectScaffold,
  getPlaywrightSuiteDir,
  inferScriptType,
  mergePlaywrightSpecIfExists,
  readExistingQaFiles,
} from "../services/playwrightScaffoldService.js";
import { prepareProjectWorkspace } from "../services/repoService.js";
import { syncAutomationToGitHub } from "../services/gitSyncService.js";
import { bulkInsertTestCases, listTestCases } from "../services/testCaseService.js";
import {
  runFullQAPipeline,
  runStep2CodebaseScan,
  runStep4GenerateTestCases,
  runStep5GenerateAutomationScripts,
  runStep6PopulateKanbanBoard,
  runStep7ExecuteReviewAndReport,
} from "../orchestrator/pipelineOrchestrator.js";
import type { McpConnectionRecord, ProjectRecord } from "../types/index.js";

function jsonContent(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
  };
}

function resolveCodeOutputTarget(project?: ProjectRecord | null): "github" | "local_path" {
  if (project?.settings?.codeOutputTarget === "local_path") return "local_path";
  if (project?.settings?.codeOutputTarget === "github") return "github";
  return project?.source_type === "local_path" ? "local_path" : "github";
}

function syncSuiteToLocalFolder(
  projectId: string,
  project?: ProjectRecord | null
): string | null {
  if (!project?.local_path) return null;
  const resolvedLocal = path.resolve(project.local_path);
  if (!fs.existsSync(resolvedLocal)) return null;
  const generatedDir = getPlaywrightSuiteDir(projectId);
  if (!fs.existsSync(generatedDir)) return null;
  const localSuiteDir = path.join(resolvedLocal, PLAYWRIGHT_PROJECT_DIR_NAME);
  if (path.resolve(generatedDir) !== path.resolve(localSuiteDir)) {
    fs.cpSync(generatedDir, localSuiteDir, { recursive: true, force: true });
  }
  return localSuiteDir;
}

export function createQAOfficeMcpServer(connection: McpConnectionRecord): McpServer {
  const server = new McpServer({
    name: "qa-office-mcp",
    version: "2.1.0",
  });

  const resolveProjectId = (explicitId?: string): string => {
    const id = explicitId?.trim() || connection.project_id || "";
    if (!id) {
      throw new Error(
        "project_id is required (pass project_id or bind a default project to this machine connection)."
      );
    }
    return id;
  };

  // 1. Verify machine connection
  server.tool(
    "verify_connection",
    "Verify this machine's QA-Office MCP connection identity and active status.",
    {},
    async () =>
      jsonContent({
        connected: true,
        machine_name: connection.machine_name,
        client_type: connection.client_type,
        default_project_id: connection.project_id,
        last_seen_at: connection.last_seen_at,
      })
  );

  // 2. List connected projects
  server.tool(
    "list_projects",
    "List all projects registered in QA-Office, including their source type, repo_url, local_path, and code_output_target (github or local_path).",
    {},
    async () => {
      const projects = await listProjects();
      return jsonContent({
        projects: projects.map((p) => ({
          id: p.id,
          name: p.name,
          source_type: p.source_type,
          code_output_target: resolveCodeOutputTarget(p),
          repo_url: p.repo_url,
          branch: p.branch,
          local_path: p.local_path,
          target_base_url: p.target_base_url,
          current_step: p.current_step,
          status: p.status,
        })),
      });
    }
  );

  // 3. Get project context (codebase scan, requirements, modules, test cases, dynamic agent instructions)
  server.tool(
    "get_project_context",
    "Fetch codebase analysis, requirements documents, existing test case modules, code_output_target, and active dynamic agent instructions for a project.",
    {
      project_id: z.string().optional().describe("QA-Office project UUID (uses machine default if omitted)"),
      module_name: z.string().optional().describe("Optional module/feature filter for test cases"),
    },
    async ({ project_id, module_name }) => {
      const pid = resolveProjectId(project_id);
      const bundle = await getProjectBundle(pid);
      if (!bundle) throw new Error(`Project ${pid} not found`);

      const [tcData, agents, sysSettings, workspaceDir] = await Promise.all([
        listTestCases(pid, module_name),
        listAgents(),
        getSystemGuardrails(),
        prepareProjectWorkspace(bundle.project),
      ]);
      const existingQaFiles = readExistingQaFiles(workspaceDir, module_name);

      return jsonContent({
        project: bundle.project,
        code_output_target: resolveCodeOutputTarget(bundle.project),
        orchestrator_client: sysSettings.orchestrator_client,
        codebase_scan: bundle.latestScan,
        existing_qa_files: existingQaFiles,
        requirements: bundle.requirements,
        modules: tcData.modules,
        test_cases: tcData.testCases,
        scripts: bundle.scripts.map((s) => ({
          id: s.id,
          file_name: s.file_name,
          script_type: s.script_type,
          revision: s.revision,
        })),
        active_agents: agents
          .filter((a) => a.is_active)
          .map((a) => ({
            slug: a.slug,
            name: a.name,
            stage: a.stage,
            model: a.model,
            thinking_effort: a.thinking_effort,
            system_instruction: a.system_instruction,
            additional_instructions: a.additional_instructions.filter((r) => r.enabled),
          })),
      });
    }
  );

  // 4. Scan codebase using QA-Office's Codebase Scanner Agent
  server.tool(
    "scan_codebase",
    "Run QA-Office's Codebase Scanner Agent (Step 2) to analyze the project's repository or local folder, map UI components/APIs/DB models/risks, and update the Kanban board.",
    {
      project_id: z.string().optional().describe("QA-Office project UUID"),
    },
    async ({ project_id }) => {
      const pid = resolveProjectId(project_id);
      const scan = await runStep2CodebaseScan(pid);
      await runStep6PopulateKanbanBoard(pid, { preserveProjectStep: true });
      return jsonContent({ scan });
    }
  );

  // 5. Run full 7-stage QA-Office AI orchestration pipeline
  server.tool(
    "run_qa_pipeline",
    "PREFERRED tool for end-to-end QA orchestration: runs QA-Office's multi-agent 7-stage pipeline (Codebase Scanner -> Test Planner -> Test Automation -> GitHub/Local Sync -> Kanban Board -> Playwright Execution & QA Report).",
    {
      project_id: z.string().optional().describe("QA-Office project UUID"),
    },
    async ({ project_id }) => {
      const pid = resolveProjectId(project_id);
      const result = await runFullQAPipeline(pid);
      return jsonContent({
        workflow_run_id: result.workflowRunId,
        code_output_target: resolveCodeOutputTarget(result.bundle.project),
        test_cases_count: result.bundle.testCases.length,
        scripts_count: result.bundle.scripts.length,
        tickets_count: result.bundle.tickets.length,
        latest_run: result.bundle.latestRun,
        latest_report: result.bundle.latestReport,
      });
    }
  );

  // 6. Generate test cases via QA-Office Test Planning Agent
  server.tool(
    "generate_module_test_cases",
    "PREFERRED tool for creating test cases: runs QA-Office's AI orchestration (auto-scans codebase if needed, invokes the Test Planning Agent to generate prioritized test cases for a module or full project, and populates the Kanban board).",
    {
      project_id: z.string().optional().describe("QA-Office project UUID"),
      module_name: z
        .string()
        .optional()
        .describe("Specific module or feature name (e.g., 'Login', 'Authentication', 'Checkout'). Leave blank for full project."),
      append: z
        .boolean()
        .optional()
        .describe("Append instead of replacing existing test cases (defaults to true when module_name is set)."),
    },
    async ({ project_id, module_name, append }) => {
      const pid = resolveProjectId(project_id);
      const existingBundle = await getProjectBundle(pid);
      if (!existingBundle) throw new Error(`Project ${pid} not found`);

      if (!existingBundle.latestScan) {
        await runStep2CodebaseScan(pid);
      }

      const created = await runStep4GenerateTestCases(pid, {
        moduleName: module_name,
        append: append ?? Boolean(module_name),
      });
      await runStep6PopulateKanbanBoard(pid, { preserveProjectStep: true });
      return jsonContent({
        orchestrated_by: "QA-Office Test Planning Agent",
        generated_count: created.length,
        module_name: module_name || "Full Project",
        test_cases: created,
      });
    }
  );

  // 7. Save test cases authored directly by an external AI agent
  server.tool(
    "save_test_cases",
    "Manually save pre-authored test cases into QA-Office PostgreSQL linked to their parent task and project (bypasses QA-Office's Test Planning Agent; prefer generate_module_test_cases for AI orchestration).",
    {
      project_id: z.string().optional().describe("QA-Office project UUID"),
      task_id: z.string().optional().describe("Optional parent Kanban task UUID"),
      test_cases: z.array(
        z.object({
          code: z.string().optional(),
          module_name: z.string().min(1),
          title: z.string().min(1),
          priority: z.enum(["Critical", "High", "Medium", "Low"]).optional(),
          preconditions: z.array(z.string()).optional(),
          steps: z.array(z.string()).optional(),
          test_data: z.string().optional(),
          expected_result: z.string().min(1),
          actual_result: z.string().optional(),
          status: z.string().optional(),
          notes_bug_id: z.string().optional(),
        })
      ),
    },
    async ({ project_id, task_id, test_cases }) => {
      const pid = resolveProjectId(project_id);
      let parentTaskId = task_id || null;
      if (!parentTaskId) {
        const activeTicket = await pool.query(
          `SELECT id FROM kanban_tickets
           WHERE project_id = $1
             AND (metadata->>'syncKey' = 'activity:test_case_generation' OR (metadata ? 'runId' AND column_id = 'in_progress'))
           ORDER BY (metadata ? 'runId') DESC, updated_at DESC
           LIMIT 1`,
          [pid]
        );
        parentTaskId = activeTicket.rows[0]?.id || null;
      }
      const saved = await bulkInsertTestCases(
        pid,
        test_cases.map((tc) => ({ ...tc, parent_task_id: parentTaskId }))
      );
      await updateProjectStep(pid, 4, "TEST_CASES_GENERATED");
      await runStep6PopulateKanbanBoard(pid, { preserveProjectStep: true });
      return jsonContent({ saved_count: saved.length, parent_task_id: parentTaskId, test_cases: saved });
    }
  );

  // 8. Generate E2E Playwright scripts via QA-Office Test Automation Agent
  server.tool(
    "generate_e2e_tests",
    "PREFERRED tool for creating Playwright E2E automation code: runs QA-Office's Test Automation Agent orchestration, scaffolds qa-automation/, writes directly to the project's configured target (GitHub branch push or local project folder), and updates the Kanban board.",
    {
      project_id: z.string().optional().describe("QA-Office project UUID"),
      module_name: z
        .string()
        .optional()
        .describe("Optional module name to scope E2E test generation (e.g., 'Login'). Omit for the entire project."),
      output_target: z
        .enum(["github", "local_path"])
        .optional()
        .describe("Optional override: 'github' to commit & push a QA branch to GitHub, or 'local_path' to write qa-automation/ directly into the local project folder. Defaults to the project's configured codeOutputTarget."),
    },
    async ({ project_id, module_name, output_target }) => {
      const pid = resolveProjectId(project_id);
      const bundle = await getProjectBundle(pid);
      if (!bundle) throw new Error(`Project ${pid} not found`);

      const target = output_target || resolveCodeOutputTarget(bundle.project);
      const scripts = await runStep5GenerateAutomationScripts(pid, undefined, {
        moduleName: module_name,
        outputTarget: target,
        syncGit: target === "github",
      });

      const localSyncPath =
        target === "local_path" ? syncSuiteToLocalFolder(pid, bundle.project) : null;

      return jsonContent({
        orchestrated_by: "QA-Office Test Automation Agent",
        code_output_target: target,
        local_project_sync_path: localSyncPath,
        generated_count: scripts.length,
        module_name: module_name || "Entire Project",
        scripts: scripts.map((s) => ({
          id: s.id,
          file_name: s.file_name,
          script_type: s.script_type,
          code: s.code,
        })),
      });
    }
  );

  // 9. Save custom E2E Playwright script authored directly by an external agent + sync to GitHub or Local Folder
  server.tool(
    "save_e2e_script",
    "Save a manually authored Playwright E2E script or Page Object into QA-Office, sync qa-automation/ to the project's configured destination (GitHub branch push or local project folder), and refresh the Kanban board. Prefer generate_e2e_tests for full QA-Office AI orchestration.",
    {
      project_id: z.string().optional().describe("QA-Office project UUID"),
      file_name: z
        .string()
        .min(1)
        .describe(
          "Path relative to qa-automation/, e.g. tests/e2e/auth/login.spec.ts, pages/LoginPage.ts, fixtures/testFixtures.ts, api/AuthClient.ts"
        ),
      script_type: z
        .enum(["spec", "page_object", "fixture", "api_client", "data", "util", "config"])
        .optional(),
      code: z.string().min(10).describe("Full Playwright TypeScript source code"),
      module_name: z
        .string()
        .optional()
        .describe("Optional feature/module name used to create a smart git branch (e.g. qa/feat-<module>-e2e)."),
      task_key: z
        .string()
        .optional()
        .describe("Optional task/ticket key used for per-task git branching (e.g. qa/task-TC-001)."),
      push_to_github: z
        .boolean()
        .optional()
        .describe(
          "Commit and push qa-automation/ to a QA branch on GitHub when project targets GitHub. Defaults to true — do NOT set to false unless the user explicitly asks to skip pushing to GitHub."
        ),
      execute_after_save: z
        .boolean()
        .optional()
        .describe("If true, immediately execute tests and generate a QA report."),
    },
    async ({
      project_id,
      file_name,
      script_type,
      code,
      module_name,
      task_key,
      push_to_github,
      execute_after_save,
    }) => {
      const pid = resolveProjectId(project_id);
      const normalizedFile = file_name
        .replace(/\\/g, "/")
        .replace(/^qa-automation\/+/i, "")
        .replace(/^\/+/, "");
      const resolvedType = inferScriptType(normalizedFile, script_type);

      const bundle = await getProjectBundle(pid);
      ensurePlaywrightProjectScaffold(
        pid,
        bundle?.project.name || "QA Project",
        bundle?.project.target_base_url || "http://localhost:3000",
        new Set([normalizedFile])
      );

      const generatedDir = getPlaywrightSuiteDir(pid);
      const safeFile = normalizedFile.replace(/^[/\\]+/, "").replace(/\.\./g, "");
      const outPath = path.join(generatedDir, safeFile);
      let finalCode = code;
      let mergedWithExisting = false;
      if (fs.existsSync(outPath)) {
        const existingDiskCode = fs.readFileSync(outPath, "utf-8");
        finalCode = mergePlaywrightSpecIfExists(existingDiskCode, code, safeFile);
        mergedWithExisting = finalCode !== code;
      }

      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, finalCode, "utf-8");

      const existingRow = await pool.query(
        "SELECT id FROM automation_scripts WHERE project_id = $1 AND file_name = $2 LIMIT 1",
        [pid, normalizedFile]
      );
      const { rows } = existingRow.rows[0]
        ? await pool.query(
            `UPDATE automation_scripts
             SET script_type = $2, code = $3, revision = revision + 1, updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [existingRow.rows[0].id, resolvedType, finalCode]
          )
        : await pool.query(
            `INSERT INTO automation_scripts (project_id, test_case_ids, file_name, script_type, framework, code, revision)
             VALUES ($1, '[]'::jsonb, $2, $3, 'playwright', $4, 1)
             RETURNING *`,
            [pid, normalizedFile, resolvedType, finalCode]
          );

      const outputTarget = resolveCodeOutputTarget(bundle?.project);
      let localSyncPath: string | null = null;
      if (outputTarget === "local_path" && bundle?.project) {
        localSyncPath = syncSuiteToLocalFolder(pid, bundle.project);
      }

      let gitSync = null;
      if (
        push_to_github !== false &&
        outputTarget === "github" &&
        bundle?.project &&
        (bundle.project.source_type === "github" || Boolean(bundle.project.repo_url))
      ) {
        gitSync = await syncAutomationToGitHub(bundle.project, {
          moduleName: module_name,
          taskKey: task_key,
        });
      }

      await updateProjectStep(pid, 5, "SCRIPTS_GENERATED");
      await runStep6PopulateKanbanBoard(pid, { preserveProjectStep: true, gitSync });

      if (execute_after_save) {
        const execOut = await runStep7ExecuteReviewAndReport(pid);
        return jsonContent({
          script: rows[0],
          code_output_target: outputTarget,
          local_project_sync_path: localSyncPath,
          merged_with_existing: mergedWithExisting,
          git_sync: gitSync,
          test_run: execOut.testRun,
          qa_report: execOut.qaReport,
        });
      }

      return jsonContent({
        script: rows[0],
        saved_to: outPath,
        code_output_target: outputTarget,
        local_project_sync_path: localSyncPath,
        merged_with_existing: mergedWithExisting,
        git_sync: gitSync,
      });
    }
  );

  // ============================================================================
  // FLOWFORGE-STYLE LIVE STAGE-BY-STAGE MCP ORCHESTRATION LOOP
  // orchestrate_qa_task -> claim_next_qa_task -> complete_qa_task
  // ============================================================================
  const ORCHESTRATION_STAGES = [
    {
      stage: "codebase" as const,
      agentStage: "codebase_scan",
      defaultSlug: "codebase_scanner",
      defaultName: "Codebase Scanner Agent",
      stepNumber: 2,
      brief:
        "Inspect the target codebase/feature files (or call scan_codebase) to map routes, UI selectors, APIs, and risks for the requested objective ONLY.",
    },
    {
      stage: "planning" as const,
      agentStage: "test_planning",
      defaultSlug: "test_planner",
      defaultName: "Test Planning Agent",
      stepNumber: 4,
      brief:
        "Design focused, prioritized test cases for the requested objective/module ONLY and persist them via save_test_cases (or generate_module_test_cases).",
    },
    {
      stage: "automation" as const,
      agentStage: "test_automation",
      defaultSlug: "test_automation",
      defaultName: "Test Automation Agent",
      stepNumber: 5,
      brief:
        "Write real, clean Playwright TypeScript Page Objects and E2E specs for ONLY the requested feature, saving them via save_e2e_script (which automatically syncs to the project's local_path or GitHub branch according to code_output_target).",
    },
    {
      stage: "execution" as const,
      agentStage: "execution_review",
      defaultSlug: "execution_investigator",
      defaultName: "Execution & Investigation Agent",
      stepNumber: 7,
      brief:
        "Verify and execute the generated Playwright tests against the target app (or verify TypeScript compilation / Playwright test discovery if app server is offline) and investigate any failures.",
    },
    {
      stage: "review" as const,
      agentStage: "qa_reporting",
      defaultSlug: "qa_reporter",
      defaultName: "QA Review & Reporting Agent",
      stepNumber: 7,
      brief:
        "Review the generated test cases, Playwright scripts, and execution results; summarize coverage, files created, and release readiness.",
    },
  ];

  // 10. Start a live FlowForge-style QA orchestration run on the Kanban board
  server.tool(
    "orchestrate_qa_task",
    "PREFERRED entry point for FlowForge-style live AI orchestration: submits the user's QA prompt to QA-Office, creates a live Kanban task immediately, and starts the stage-by-stage claim_next_qa_task -> complete_qa_task loop (Codebase -> Planning -> Automation -> Execution -> Review).",
    {
      project_id: z.string().optional().describe("QA-Office project UUID"),
      objective: z.string().min(3).describe("The user's QA request (e.g., 'Create test cases and E2E tests for Login feature only')"),
      module_name: z.string().optional().describe("Optional feature/module scope (e.g., 'Login')"),
    },
    async ({ project_id, objective, module_name }) => {
      const guardrails = await getSystemGuardrails();
      if (guardrails.global_ai_paused) {
        return jsonContent({
          paused: true,
          message: "All AI agents are currently paused by the user. Resume agents in QA-Office to start orchestration.",
        });
      }
      const pid = resolveProjectId(project_id);
      const bundle = await getProjectBundle(pid);
      if (!bundle) throw new Error(`Project ${pid} not found`);

      const initLog = [
        {
          step: 1,
          name: "orchestrate_qa_task",
          agent: "QA-Office Orchestrator",
          status: "completed",
          message: objective,
          timestamp: new Date().toISOString(),
        },
      ];

      const { rows: runRows } = await pool.query(
        `INSERT INTO workflow_runs (project_id, status, current_step, step_logs)
         VALUES ($1, 'RUNNING', 1, $2::jsonb)
         RETURNING *`,
        [pid, JSON.stringify(initLog)]
      );
      const run = runRows[0];

      const ticketKey = `QA-${Math.floor(1000 + Math.random() * 9000)}`;
      const title = module_name?.trim()
        ? `[${module_name.trim()}] ${objective.slice(0, 90)}`
        : objective.slice(0, 110);

      const nowIso = new Date().toISOString();
      const { rows: ticketRows } = await pool.query(
        `INSERT INTO kanban_tickets (
          project_id, ticket_key, title, description, column_id, workflow_stage, ticket_type,
          priority, assigned_agent_slug, assigned_agent_name, linked_entity_id, metadata,
          agent_logs, execution_history, retry_count, position
        )
        VALUES ($1, $2, $3, $4, 'todo', 'codebase', 'scan', 'High', 'codebase_scanner', 'Codebase Scanner Agent', $5, $6::jsonb, $7::jsonb, $8::jsonb, 0, 0)
        RETURNING *`,
        [
          pid,
          ticketKey,
          title,
          objective,
          run.id,
          JSON.stringify({
            runId: run.id,
            objective,
            moduleName: module_name?.trim() || null,
            currentStage: "codebase",
            executionStatus: "pending",
            stagesCompleted: [],
          }),
          JSON.stringify([
            {
              timestamp: nowIso,
              level: "info",
              agent: "QA-Office Orchestrator",
              message: `Task queued in To Do: ${objective}`,
            },
          ]),
          JSON.stringify([
            {
              timestamp: nowIso,
              status: "todo",
              agent: "QA-Office Orchestrator",
              note: "Task created and waiting for AI agent",
              attempt: 1,
            },
          ]),
        ]
      );

      return jsonContent({
        run_id: run.id,
        task_id: ticketRows[0].id,
        ticket_key: ticketKey,
        project_id: pid,
        project_name: bundle.project.name,
        code_output_target: resolveCodeOutputTarget(bundle.project),
        local_path: bundle.project.local_path,
        repo_url: bundle.project.repo_url,
        objective,
        module_name: module_name?.trim() || null,
        next_action:
          "Now call claim_next_qa_task(run_id) and execute each stage (codebase -> planning -> automation -> execution -> review) in order, calling complete_qa_task after finishing each stage.",
      });
    }
  );

  // 11. Claim the next stage in the active QA orchestration run
  server.tool(
    "claim_next_qa_task",
    "Claim the next runnable stage (codebase -> planning -> automation -> execution -> review) for an active QA-Office orchestration run. Moves the live Kanban card to that stage with a Running indicator and returns the active agent's instructions.",
    {
      project_id: z.string().optional().describe("QA-Office project UUID"),
      run_id: z.string().optional().describe("Run ID returned by orchestrate_qa_task"),
    },
    async ({ project_id, run_id }) => {
      const guardrails = await getSystemGuardrails();
      if (guardrails.global_ai_paused) {
        return jsonContent({
          done: false,
          paused: true,
          message: "All AI agents are currently paused by the user. Wait until agents are resumed in QA-Office.",
        });
      }
      const pid = resolveProjectId(project_id);
      const bundle = await getProjectBundle(pid);
      if (!bundle) throw new Error(`Project ${pid} not found`);

      const runRes = run_id
        ? await pool.query("SELECT * FROM workflow_runs WHERE id = $1 AND project_id = $2", [
            run_id,
            pid,
          ])
        : await pool.query(
            "SELECT * FROM workflow_runs WHERE project_id = $1 AND status = 'RUNNING' ORDER BY started_at DESC LIMIT 1",
            [pid]
          );
      const run = runRes.rows[0];
      if (!run) {
        return jsonContent({
          done: true,
          message: "No active RUNNING orchestration found. Call orchestrate_qa_task first.",
        });
      }

      const ticketRes = await pool.query(
        "SELECT * FROM kanban_tickets WHERE project_id = $1 AND linked_entity_id = $2 ORDER BY created_at DESC LIMIT 1",
        [pid, run.id]
      );
      const ticket = ticketRes.rows[0];
      const meta = (ticket?.metadata || {}) as Record<string, unknown>;
      const completed = Array.isArray(meta.stagesCompleted)
        ? (meta.stagesCompleted as string[])
        : [];

      const nextStageDef = ORCHESTRATION_STAGES.find((s) => !completed.includes(s.stage));
      if (!nextStageDef) {
        const nowIso = new Date().toISOString();
        await pool.query(
          "UPDATE workflow_runs SET status = 'COMPLETED', completed_at = NOW() WHERE id = $1",
          [run.id]
        );
        if (ticket) {
          const prevLogs = Array.isArray(ticket.agent_logs) ? ticket.agent_logs : [];
          const prevHistory = Array.isArray(ticket.execution_history) ? ticket.execution_history : [];
          await pool.query(
            `UPDATE kanban_tickets
             SET column_id = 'done',
                 completed_at = NOW(),
                 failure_reason = NULL,
                 metadata = $2::jsonb,
                 agent_logs = $3::jsonb,
                 execution_history = $4::jsonb,
                 updated_at = NOW()
             WHERE id = $1`,
            [
              ticket.id,
              JSON.stringify({ ...meta, executionStatus: "passed" }),
              JSON.stringify([
                ...prevLogs,
                {
                  timestamp: nowIso,
                  level: "info",
                  agent: ticket.assigned_agent_name || "QA-Office Orchestrator",
                  message: "All QA orchestration stages completed and validated.",
                },
              ].slice(-100)),
              JSON.stringify([
                ...prevHistory,
                {
                  timestamp: nowIso,
                  status: "done",
                  agent: ticket.assigned_agent_name || "QA-Office Orchestrator",
                  note: "All orchestration stages completed",
                  attempt: (ticket.retry_count || 0) + 1,
                },
              ].slice(-50)),
            ]
          );
        }
        return jsonContent({
          done: true,
          run_id: run.id,
          status: "COMPLETED",
          message: "All QA orchestration stages completed.",
        });
      }

      const agents = await listAgents();
      const matchedAgent =
        agents.find((a) => a.stage === nextStageDef.agentStage && a.is_active) ||
        agents.find((a) => a.slug === nextStageDef.defaultSlug) ||
        null;

      const agentSlug = matchedAgent?.slug || nextStageDef.defaultSlug;
      const agentName = matchedAgent?.name || nextStageDef.defaultName;

      if (ticket) {
        const nowIso = new Date().toISOString();
        const prevLogs = Array.isArray(ticket.agent_logs) ? ticket.agent_logs : [];
        const prevHistory = Array.isArray(ticket.execution_history) ? ticket.execution_history : [];
        await pool.query(
          `UPDATE kanban_tickets
           SET column_id = 'in_progress',
               workflow_stage = $2,
               assigned_agent_slug = $3,
               assigned_agent_name = $4,
               started_at = COALESCE(started_at, NOW()),
               completed_at = NULL,
               failure_reason = NULL,
               metadata = $5::jsonb,
               agent_logs = $6::jsonb,
               execution_history = $7::jsonb,
               updated_at = NOW()
           WHERE id = $1`,
          [
            ticket.id,
            nextStageDef.stage,
            agentSlug,
            agentName,
            JSON.stringify({
              ...meta,
              currentStage: nextStageDef.stage,
              executionStatus: "in_progress",
            }),
            JSON.stringify([
              ...prevLogs,
              {
                timestamp: nowIso,
                level: "info",
                agent: agentName,
                message: `Claimed stage '${nextStageDef.stage}' — task moved to In Progress.`,
              },
            ].slice(-100)),
            JSON.stringify([
              ...prevHistory,
              {
                timestamp: nowIso,
                status: "in_progress",
                agent: agentName,
                note: `Started '${nextStageDef.stage}' stage`,
                attempt: (ticket.retry_count || 0) + 1,
              },
            ].slice(-50)),
          ]
        );
      }

      return jsonContent({
        done: false,
        run_id: run.id,
        task_id: ticket?.id || run.id,
        ticket_key: ticket?.ticket_key || null,
        current_stage: nextStageDef.stage,
        objective: meta.objective || ticket?.description || "",
        module_name: meta.moduleName || null,
        code_output_target: resolveCodeOutputTarget(bundle.project),
        local_path: bundle.project.local_path,
        repo_url: bundle.project.repo_url,
        target_base_url: bundle.project.target_base_url,
        assigned_agent: {
          slug: agentSlug,
          name: agentName,
          model: matchedAgent?.model || "gemini-2.5-flash",
          thinking_effort: matchedAgent?.thinking_effort || "medium",
          system_instruction: matchedAgent?.system_instruction || nextStageDef.brief,
          additional_instructions: (matchedAgent?.additional_instructions || []).filter(
            (r) => r.enabled
          ),
        },
        stage_instructions: nextStageDef.brief,
        next_action: `Execute ONLY the '${nextStageDef.stage}' stage for real, then call complete_qa_task(task_id, stage='${nextStageDef.stage}', outcome, summary, files_changed).`,
      });
    }
  );

  // 12. Complete a claimed QA orchestration stage and advance the Kanban card
  server.tool(
    "complete_qa_task",
    "Report completion of the current claimed QA orchestration stage (codebase, planning, automation, execution, or review), update the live Kanban board, and then call claim_next_qa_task.",
    {
      project_id: z.string().optional().describe("QA-Office project UUID"),
      task_id: z.string().min(1).describe("task_id returned by claim_next_qa_task"),
      stage: z.enum(["codebase", "planning", "automation", "execution", "review"]),
      outcome: z.enum(["PASSED", "FAILED", "NEEDS_CHANGES"]).default("PASSED"),
      summary: z.string().min(3).describe("Concise summary of what was completed in this stage"),
      files_changed: z.array(z.string()).optional().describe("Files created or modified"),
    },
    async ({ project_id, task_id, stage, outcome, summary, files_changed }) => {
      const pid = resolveProjectId(project_id);
      const ticketRes = await pool.query(
        "SELECT * FROM kanban_tickets WHERE id = $1 AND project_id = $2",
        [task_id, pid]
      );
      const ticket = ticketRes.rows[0];
      if (!ticket) throw new Error(`Orchestration task ${task_id} not found`);

      const meta = (ticket.metadata || {}) as Record<string, unknown>;
      const prevCompleted = Array.isArray(meta.stagesCompleted)
        ? (meta.stagesCompleted as string[])
        : [];
      const stagesCompleted =
        outcome === "PASSED" && !prevCompleted.includes(stage)
          ? [...prevCompleted, stage]
          : prevCompleted;

      const stageDef = ORCHESTRATION_STAGES.find((s) => s.stage === stage);
      const allDone = ORCHESTRATION_STAGES.every((s) => stagesCompleted.includes(s.stage));
      const nextStageDef = ORCHESTRATION_STAGES.find((s) => !stagesCompleted.includes(s.stage));
      const isFailed = outcome === "FAILED" || outcome === "NEEDS_CHANGES";
      const nextColumn = isFailed ? "failed" : allDone ? "done" : "todo";
      const nowIso = new Date().toISOString();

      const prevLogs = Array.isArray(ticket.agent_logs) ? ticket.agent_logs : [];
      const prevHistory = Array.isArray(ticket.execution_history) ? ticket.execution_history : [];

      const updatedMeta = {
        ...meta,
        currentStage: nextStageDef?.stage || stage,
        stagesCompleted,
        lastSummary: summary,
        filesChanged: files_changed || (meta.filesChanged as string[]) || [],
        executionStatus: isFailed ? "failed" : allDone ? "passed" : "pending",
      };

      const nextLogs = [
        ...prevLogs,
        {
          timestamp: nowIso,
          level: isFailed ? "error" : "info",
          agent: ticket.assigned_agent_name,
          message: `[${stage.toUpperCase()} - ${outcome}]: ${summary}`,
        },
      ].slice(-100);

      const nextHistory = [
        ...prevHistory,
        {
          timestamp: nowIso,
          status: nextColumn,
          agent: ticket.assigned_agent_name,
          note: `[${stage.toUpperCase()} - ${outcome}]: ${summary}`,
          attempt: (ticket.retry_count || 0) + 1,
          failureReason: isFailed ? summary : null,
        },
      ].slice(-50);

      await pool.query(
        `UPDATE kanban_tickets
         SET description = $2,
             column_id = $3,
             workflow_stage = $4,
             completed_at = CASE WHEN $3 = 'done' THEN NOW() ELSE NULL END,
             failure_reason = $5,
             metadata = $6::jsonb,
             agent_logs = $7::jsonb,
             execution_history = $8::jsonb,
             updated_at = NOW()
         WHERE id = $1`,
        [
          ticket.id,
          `${meta.objective || ticket.title}\n\n[${stage.toUpperCase()}]: ${summary}`,
          nextColumn,
          nextStageDef?.stage || stage,
          isFailed ? summary : null,
          JSON.stringify(updatedMeta),
          JSON.stringify(nextLogs),
          JSON.stringify(nextHistory),
        ]
      );

      if (ticket.linked_entity_id) {
        const runRes = await pool.query("SELECT * FROM workflow_runs WHERE id = $1", [
          ticket.linked_entity_id,
        ]);
        const run = runRes.rows[0];
        if (run) {
          const logs = Array.isArray(run.step_logs) ? run.step_logs : [];
          logs.push({
            step: stageDef?.stepNumber || 1,
            name: stage,
            agent: ticket.assigned_agent_name,
            status: outcome === "FAILED" ? "failed" : "completed",
            message: summary,
            timestamp: nowIso,
          });
          const runStatus = outcome === "FAILED" ? "FAILED" : allDone ? "COMPLETED" : "RUNNING";
          await pool.query(
            `UPDATE workflow_runs
             SET status = $2,
                 current_step = GREATEST(current_step, $3),
                 step_logs = $4::jsonb,
                 completed_at = CASE WHEN $2 IN ('COMPLETED', 'FAILED') THEN NOW() ELSE completed_at END
             WHERE id = $1`,
            [
              run.id,
              runStatus,
              stageDef?.stepNumber || 1,
              JSON.stringify(logs),
            ]
          );
        }
      }

      if (stageDef) {
        await updateProjectStep(pid, stageDef.stepNumber, `${stage.toUpperCase()}_${outcome}`);
      }

      return jsonContent({
        task_id: ticket.id,
        completed_stage: stage,
        outcome,
        stages_completed: stagesCompleted,
        next_stage: nextStageDef?.stage || null,
        done: allDone,
        next_action: allDone
          ? "All QA orchestration stages are complete."
          : `Call claim_next_qa_task to proceed to the '${nextStageDef?.stage}' stage.`,
      });
    }
  );

  return server;
}
