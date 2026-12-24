import fs from "node:fs";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import { listAgents } from "../services/agentService.js";
import { getSystemGuardrails } from "../services/usageService.js";
import { getProjectBundle, listProjects, updateProjectStep } from "../services/projectService.js";
import {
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
  runStep4GenerateTestCases,
  runStep5GenerateAutomationScripts,
  runStep6PopulateKanbanBoard,
  runStep7ExecuteReviewAndReport,
} from "../orchestrator/pipelineOrchestrator.js";
import type { McpConnectionRecord } from "../types/index.js";

function jsonContent(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
  };
}

export function createQAOfficeMcpServer(connection: McpConnectionRecord): McpServer {
  const server = new McpServer({
    name: "qa-office-mcp",
    version: "2.0.0",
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
    "List all projects registered in QA-Office so you can pick a project_id.",
    {},
    async () => {
      const projects = await listProjects();
      return jsonContent({
        projects: projects.map((p) => ({
          id: p.id,
          name: p.name,
          source_type: p.source_type,
          repo_url: p.repo_url,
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
    "Fetch codebase analysis, requirements documents, existing test case modules, and active dynamic agent instructions for a project.",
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

  // 4. Generate test cases for a specific module or entire project
  server.tool(
    "generate_module_test_cases",
    "Generate and save prioritized test cases for a specific module/feature or the entire project.",
    {
      project_id: z.string().optional().describe("QA-Office project UUID"),
      module_name: z
        .string()
        .optional()
        .describe("Specific module or feature name (e.g., 'Authentication', 'Checkout'). Leave blank for full project."),
      append: z
        .boolean()
        .optional()
        .describe("Append instead of replacing existing test cases (defaults to true when module_name is set)."),
    },
    async ({ project_id, module_name, append }) => {
      const pid = resolveProjectId(project_id);
      const created = await runStep4GenerateTestCases(pid, {
        moduleName: module_name,
        append: append ?? Boolean(module_name),
      });
      await runStep6PopulateKanbanBoard(pid);
      return jsonContent({
        generated_count: created.length,
        module_name: module_name || "Full Project",
        test_cases: created,
      });
    }
  );

  // 5. Save test cases authored directly by Antigravity or another AI agent
  server.tool(
    "save_test_cases",
    "Directly save structured test cases authored by the connected AI agent into QA-Office PostgreSQL (supports all 11 table columns).",
    {
      project_id: z.string().optional().describe("QA-Office project UUID"),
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
    async ({ project_id, test_cases }) => {
      const pid = resolveProjectId(project_id);
      const saved = await bulkInsertTestCases(pid, test_cases);
      await updateProjectStep(pid, 4, "TEST_CASES_GENERATED");
      await runStep6PopulateKanbanBoard(pid);
      return jsonContent({ saved_count: saved.length, test_cases: saved });
    }
  );

  // 6. Generate E2E Playwright scripts for entire project or a specific module
  server.tool(
    "generate_e2e_tests",
    "Generate Playwright TypeScript E2E automation scripts for the entire project or a specific module/feature.",
    {
      project_id: z.string().optional().describe("QA-Office project UUID"),
      module_name: z
        .string()
        .optional()
        .describe("Optional module name to scope E2E test generation. Omit for the entire project."),
    },
    async ({ project_id, module_name }) => {
      const pid = resolveProjectId(project_id);
      const scripts = await runStep5GenerateAutomationScripts(pid, undefined, {
        moduleName: module_name,
      });
      await runStep6PopulateKanbanBoard(pid);
      return jsonContent({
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

  // 7. Save custom E2E Playwright script authored directly by Antigravity + optional run
  server.tool(
    "save_e2e_script",
    "Save a Playwright E2E test script or Page Object directly into a QA-Office project and refresh the Kanban board.",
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
        .describe("Auto-branch, commit, and push qa-automation/ to the connected GitHub repo (defaults to true)."),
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

      let gitSync = null;
      if (push_to_github !== false && bundle?.project.source_type === "github") {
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
          merged_with_existing: mergedWithExisting,
          git_sync: gitSync,
          test_run: execOut.testRun,
          qa_report: execOut.qaReport,
        });
      }

      return jsonContent({
        script: rows[0],
        saved_to: outPath,
        merged_with_existing: mergedWithExisting,
        git_sync: gitSync,
      });
    }
  );

  return server;
}
