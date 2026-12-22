import { pool } from "../db/pool.js";
import type {
  ApprovalRequestRecord,
  AutomationScriptRecord,
  CodebaseScanRecord,
  InlineSourceFile,
  KanbanColumnId,
  KanbanTicketRecord,
  ProjectRecord,
  ProjectSourceType,
  QAReportRecord,
  RequirementDocumentRecord,
  TestCaseRecord,
  TestRunRecord,
} from "../types/index.js";

export async function listProjects(): Promise<ProjectRecord[]> {
  const { rows } = await pool.query("SELECT * FROM projects ORDER BY updated_at DESC, created_at DESC");
  return rows as ProjectRecord[];
}

export async function getProjectById(projectId: string): Promise<ProjectRecord | null> {
  const { rows } = await pool.query("SELECT * FROM projects WHERE id = $1", [projectId]);
  return (rows[0] as ProjectRecord) || null;
}

export async function createProject(input: {
  name: string;
  source_type: ProjectSourceType;
  repo_url?: string | null;
  branch?: string;
  local_path?: string | null;
  target_base_url?: string;
  inline_files?: InlineSourceFile[];
}): Promise<ProjectRecord> {
  const { rows } = await pool.query(
    `INSERT INTO projects (
      name, source_type, repo_url, branch, local_path, target_base_url, inline_files, current_step, status
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 1, 'CONNECTED')
    RETURNING *`,
    [
      input.name.trim(),
      input.source_type,
      input.repo_url || null,
      input.branch || "main",
      input.local_path || null,
      input.target_base_url || "http://localhost:3000",
      JSON.stringify(input.inline_files || []),
    ]
  );
  return rows[0] as ProjectRecord;
}

export async function updateProjectStep(
  projectId: string,
  step: number,
  status: string
): Promise<ProjectRecord | null> {
  const { rows } = await pool.query(
    `UPDATE projects
     SET current_step = GREATEST(current_step, $2),
         status = $3,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [projectId, step, status]
  );
  return (rows[0] as ProjectRecord) || null;
}

export async function deleteProject(projectId: string): Promise<boolean> {
  const { rowCount } = await pool.query("DELETE FROM projects WHERE id = $1", [projectId]);
  return (rowCount ?? 0) > 0;
}

export async function addRequirementDocument(
  projectId: string,
  input: {
    title: string;
    doc_type?: string;
    file_name?: string | null;
    mime_type?: string | null;
    content: string;
  }
): Promise<RequirementDocumentRecord> {
  const { rows } = await pool.query(
    `INSERT INTO requirements_documents (project_id, title, doc_type, file_name, mime_type, content)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [
      projectId,
      input.title.trim(),
      input.doc_type || "SRS",
      input.file_name || null,
      input.mime_type || null,
      input.content,
    ]
  );
  await updateProjectStep(projectId, 3, "REQUIREMENTS_UPLOADED");
  return rows[0] as RequirementDocumentRecord;
}

export async function deleteRequirementDocument(
  projectId: string,
  docId: string
): Promise<boolean> {
  const { rowCount } = await pool.query(
    "DELETE FROM requirements_documents WHERE id = $1 AND project_id = $2",
    [docId, projectId]
  );
  return (rowCount ?? 0) > 0;
}

export async function moveKanbanTicket(
  projectId: string,
  ticketId: string,
  columnId: KanbanColumnId
): Promise<KanbanTicketRecord | null> {
  const { rows } = await pool.query(
    `UPDATE kanban_tickets
     SET column_id = $3, updated_at = NOW()
     WHERE id = $1 AND project_id = $2
     RETURNING *`,
    [ticketId, projectId, columnId]
  );
  return (rows[0] as KanbanTicketRecord) || null;
}

export async function approveStagedGitHubIssue(
  projectId: string,
  reportId: string,
  issueId: string,
  approved: boolean
): Promise<QAReportRecord | null> {
  const { rows } = await pool.query(
    "SELECT * FROM qa_reports WHERE id = $1 AND project_id = $2",
    [reportId, projectId]
  );
  if (!rows[0]) return null;

  const report = rows[0] as QAReportRecord;
  const updatedIssues = (report.staged_github_issues || []).map((issue) =>
    issue.id === issueId ? { ...issue, approved } : issue
  );

  const { rows: updated } = await pool.query(
    `UPDATE qa_reports
     SET staged_github_issues = $2::jsonb
     WHERE id = $1
     RETURNING *`,
    [reportId, JSON.stringify(updatedIssues)]
  );
  return (updated[0] as QAReportRecord) || null;
}

export async function getProjectBundle(projectId: string): Promise<{
  project: ProjectRecord;
  latestScan: CodebaseScanRecord | null;
  requirements: RequirementDocumentRecord[];
  testCases: TestCaseRecord[];
  scripts: AutomationScriptRecord[];
  tickets: KanbanTicketRecord[];
  latestRun: TestRunRecord | null;
  testRuns: TestRunRecord[];
  latestReport: QAReportRecord | null;
  approvals: ApprovalRequestRecord[];
} | null> {
  const project = await getProjectById(projectId);
  if (!project) return null;

  const [scanRes, reqRes, tcRes, scriptRes, ticketRes, runRes, reportRes, approvalRes] =
    await Promise.all([
      pool.query(
        "SELECT * FROM codebase_scans WHERE project_id = $1 ORDER BY created_at DESC LIMIT 1",
        [projectId]
      ),
      pool.query(
        "SELECT * FROM requirements_documents WHERE project_id = $1 ORDER BY created_at DESC",
        [projectId]
      ),
      pool.query("SELECT * FROM test_cases WHERE project_id = $1 ORDER BY code ASC, created_at ASC", [
        projectId,
      ]),
      pool.query(
        "SELECT * FROM automation_scripts WHERE project_id = $1 ORDER BY script_type DESC, file_name ASC",
        [projectId]
      ),
      pool.query(
        "SELECT * FROM kanban_tickets WHERE project_id = $1 ORDER BY column_id ASC, position ASC, created_at ASC",
        [projectId]
      ),
      pool.query(
        "SELECT * FROM test_runs WHERE project_id = $1 ORDER BY created_at DESC LIMIT 10",
        [projectId]
      ),
      pool.query(
        "SELECT * FROM qa_reports WHERE project_id = $1 ORDER BY created_at DESC LIMIT 1",
        [projectId]
      ),
      pool.query(
        `SELECT * FROM approval_requests
         WHERE project_id = $1
         ORDER BY CASE status WHEN 'PENDING' THEN 0 ELSE 1 END, created_at DESC`,
        [projectId]
      ),
    ]);

  const testRuns = runRes.rows as TestRunRecord[];

  return {
    project,
    latestScan: (scanRes.rows[0] as CodebaseScanRecord) || null,
    requirements: reqRes.rows as RequirementDocumentRecord[],
    testCases: tcRes.rows as TestCaseRecord[],
    scripts: scriptRes.rows as AutomationScriptRecord[],
    tickets: ticketRes.rows as KanbanTicketRecord[],
    latestRun: testRuns[0] || null,
    testRuns,
    latestReport: (reportRes.rows[0] as QAReportRecord) || null,
    approvals: approvalRes.rows as ApprovalRequestRecord[],
  };
}
