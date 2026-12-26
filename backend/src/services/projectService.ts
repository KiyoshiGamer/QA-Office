import { pool } from "../db/pool.js";
import type {
  ApprovalRequestRecord,
  AutomationScriptRecord,
  CodebaseScanRecord,
  InlineSourceFile,
  KanbanAgentLogEntry,
  KanbanColumnId,
  KanbanExecutionHistoryEntry,
  KanbanTicketRecord,
  KanbanWorkflowStage,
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
  settings?: Record<string, unknown>;
}): Promise<ProjectRecord> {
  const { rows } = await pool.query(
    `INSERT INTO projects (
      name, source_type, repo_url, branch, local_path, target_base_url, inline_files, current_step, status, settings
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 1, 'CONNECTED', $8::jsonb)
    RETURNING *`,
    [
      input.name.trim(),
      input.source_type,
      input.repo_url || null,
      input.branch || "main",
      input.local_path || null,
      input.target_base_url || "http://localhost:3000",
      JSON.stringify(input.inline_files || []),
      JSON.stringify(input.settings || {}),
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

export async function updateProject(
  projectId: string,
  patch: {
    name?: string;
    source_type?: ProjectSourceType;
    repo_url?: string | null;
    branch?: string;
    local_path?: string | null;
    target_base_url?: string;
    settings?: Record<string, unknown>;
  }
): Promise<ProjectRecord | null> {
  const existing = await getProjectById(projectId);
  if (!existing) return null;

  const mergedSettings =
    patch.settings !== undefined
      ? { ...(existing.settings || {}), ...patch.settings }
      : existing.settings || {};

  const { rows } = await pool.query(
    `UPDATE projects
     SET name = $2,
         source_type = $3,
         repo_url = $4,
         branch = $5,
         local_path = $6,
         target_base_url = $7,
         settings = $8::jsonb,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [
      projectId,
      patch.name !== undefined ? patch.name.trim() : existing.name,
      patch.source_type !== undefined ? patch.source_type : existing.source_type,
      patch.repo_url !== undefined ? patch.repo_url : existing.repo_url,
      patch.branch !== undefined ? patch.branch : existing.branch,
      patch.local_path !== undefined ? patch.local_path : existing.local_path,
      patch.target_base_url !== undefined ? patch.target_base_url : existing.target_base_url,
      JSON.stringify(mergedSettings),
    ]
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

function mapColumnToExecStatus(columnId: KanbanColumnId): string {
  switch (columnId) {
    case "todo":
      return "pending";
    case "in_progress":
      return "in_progress";
    case "done":
      return "passed";
    case "failed":
      return "failed";
  }
}

export async function moveKanbanTicket(
  projectId: string,
  ticketId: string,
  columnId: KanbanColumnId
): Promise<KanbanTicketRecord | null> {
  const existingRes = await pool.query(
    "SELECT * FROM kanban_tickets WHERE id = $1 AND project_id = $2",
    [ticketId, projectId]
  );
  const existing = existingRes.rows[0] as KanbanTicketRecord | undefined;
  if (!existing) return null;

  const now = new Date().toISOString();
  const prevHistory = Array.isArray(existing.execution_history) ? existing.execution_history : [];
  const prevLogs = Array.isArray(existing.agent_logs) ? existing.agent_logs : [];
  const prevMeta = (existing.metadata || {}) as Record<string, unknown>;
  const attempt = (existing.retry_count || 0) + 1;

  const nextHistory: KanbanExecutionHistoryEntry[] = [
    ...prevHistory,
    {
      timestamp: now,
      status: columnId,
      agent: existing.assigned_agent_name,
      note: `Moved from ${existing.column_id} to ${columnId}`,
      attempt,
      failureReason: columnId === "failed" ? existing.failure_reason : null,
    },
  ].slice(-50);

  const nextLogs: KanbanAgentLogEntry[] = [
    ...prevLogs,
    {
      timestamp: now,
      level: columnId === "failed" ? ("error" as const) : ("info" as const),
      agent: existing.assigned_agent_name,
      message: `Status changed to ${columnId.replace("_", " ")}`,
    },
  ].slice(-100);

  const nextMeta = {
    ...prevMeta,
    executionStatus: mapColumnToExecStatus(columnId),
  };

  const startedAt =
    columnId === "in_progress"
      ? existing.started_at || now
      : existing.started_at;
  const completedAt =
    columnId === "done"
      ? now
      : columnId === "todo" || columnId === "in_progress"
      ? null
      : existing.completed_at;
  const failureReason =
    columnId === "done" || columnId === "todo"
      ? null
      : existing.failure_reason;

  const { rows } = await pool.query(
    `UPDATE kanban_tickets
     SET column_id = $3,
         metadata = $4::jsonb,
         started_at = $5,
         completed_at = $6,
         failure_reason = $7,
         agent_logs = $8::jsonb,
         execution_history = $9::jsonb,
         updated_at = NOW()
     WHERE id = $1 AND project_id = $2
     RETURNING *`,
    [
      ticketId,
      projectId,
      columnId,
      JSON.stringify(nextMeta),
      startedAt,
      completedAt,
      failureReason,
      JSON.stringify(nextLogs),
      JSON.stringify(nextHistory),
    ]
  );
  return (rows[0] as KanbanTicketRecord) || null;
}

export async function retryKanbanTicket(
  projectId: string,
  ticketId: string
): Promise<KanbanTicketRecord | null> {
  const existingRes = await pool.query(
    "SELECT * FROM kanban_tickets WHERE id = $1 AND project_id = $2",
    [ticketId, projectId]
  );
  const existing = existingRes.rows[0] as KanbanTicketRecord | undefined;
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextRetryCount = (existing.retry_count || 0) + 1;
  const prevHistory = Array.isArray(existing.execution_history) ? existing.execution_history : [];
  const prevLogs = Array.isArray(existing.agent_logs) ? existing.agent_logs : [];
  const prevMeta = (existing.metadata || {}) as Record<string, unknown>;

  const nextHistory: KanbanExecutionHistoryEntry[] = [
    ...prevHistory,
    {
      timestamp: now,
      status: "todo" as const,
      agent: existing.assigned_agent_name,
      note: `Retried failed task (attempt #${nextRetryCount + 1}) — moved back to To Do`,
      attempt: nextRetryCount + 1,
      failureReason: existing.failure_reason || null,
    },
  ].slice(-50);

  const nextLogs: KanbanAgentLogEntry[] = [
    ...prevLogs,
    {
      timestamp: now,
      level: "info" as const,
      agent: existing.assigned_agent_name,
      message: `Retry requested (#${nextRetryCount}). Previous failure preserved in history; task moved back to To Do.`,
    },
  ].slice(-100);

  const nextMeta = {
    ...prevMeta,
    executionStatus: "pending",
    retriedAt: now,
    lastFailureReason: existing.failure_reason || prevMeta.lastFailureReason || null,
  };

  const { rows } = await pool.query(
    `UPDATE kanban_tickets
     SET column_id = 'todo',
         retry_count = $3,
         completed_at = NULL,
         failure_reason = NULL,
         metadata = $4::jsonb,
         agent_logs = $5::jsonb,
         execution_history = $6::jsonb,
         updated_at = NOW()
     WHERE id = $1 AND project_id = $2
     RETURNING *`,
    [
      ticketId,
      projectId,
      nextRetryCount,
      JSON.stringify(nextMeta),
      JSON.stringify(nextLogs),
      JSON.stringify(nextHistory),
    ]
  );

  // If this ticket is tied to a live workflow run that failed, re-open the run so an agent can claim it
  if (typeof prevMeta.runId === "string" && prevMeta.runId) {
    await pool.query(
      `UPDATE workflow_runs
       SET status = 'RUNNING', completed_at = NULL
       WHERE id = $1 AND status = 'FAILED'`,
      [prevMeta.runId]
    );
  }

  return (rows[0] as KanbanTicketRecord) || null;
}

export interface UpsertKanbanTaskInput {
  projectId: string;
  syncKey: string;
  ticketKey: string;
  title: string;
  description: string;
  columnId: KanbanColumnId;
  workflowStage: KanbanWorkflowStage;
  ticketType: "scan" | "test_case" | "script" | "run" | "report";
  priority: "Critical" | "High" | "Medium" | "Low";
  assignedAgentSlug: string;
  assignedAgentName: string;
  linkedEntityId?: string | null;
  parentTaskId?: string | null;
  dependsOnTaskIds?: string[];
  metadata?: Record<string, unknown>;
  startedAt?: string | null;
  completedAt?: string | null;
  failureReason?: string | null;
  logEntry?: Omit<KanbanAgentLogEntry, "timestamp"> & { timestamp?: string };
  historyNote?: string;
  position?: number;
  preserveRetriedTodo?: boolean;
}

export async function upsertKanbanTask(
  input: UpsertKanbanTaskInput
): Promise<KanbanTicketRecord> {
  const now = new Date().toISOString();

  // Match existing ticket by stable syncKey first, then fallback to (ticket_type, linked_entity_id)
  let existingRes = await pool.query(
    `SELECT * FROM kanban_tickets
     WHERE project_id = $1 AND metadata->>'syncKey' = $2
     ORDER BY created_at DESC
     LIMIT 1`,
    [input.projectId, input.syncKey]
  );

  if (!existingRes.rows[0] && input.linkedEntityId) {
    existingRes = await pool.query(
      `SELECT * FROM kanban_tickets
       WHERE project_id = $1
         AND ticket_type = $2
         AND linked_entity_id = $3
         AND NOT (metadata ? 'runId')
       ORDER BY created_at DESC
       LIMIT 1`,
      [input.projectId, input.ticketType, input.linkedEntityId]
    );
  }

  const existing = existingRes.rows[0] as KanbanTicketRecord | undefined;

  if (existing) {
    const prevMeta = (existing.metadata || {}) as Record<string, unknown>;
    const prevLogs = Array.isArray(existing.agent_logs) ? existing.agent_logs : [];
    const prevHistory = Array.isArray(existing.execution_history) ? existing.execution_history : [];

    // Preserve a manually retried task waiting in To Do or actively In Progress during passive board sync
    const effectiveColumn: KanbanColumnId =
      input.preserveRetriedTodo &&
      (existing.column_id === "todo" || existing.column_id === "in_progress")
        ? existing.column_id
        : input.columnId;

    const statusChanged = existing.column_id !== effectiveColumn;
    const attempt = (existing.retry_count || 0) + 1;

    const nextLogs: KanbanAgentLogEntry[] = input.logEntry
      ? [
          ...prevLogs,
          {
            timestamp: input.logEntry.timestamp || now,
            level: input.logEntry.level,
            agent: input.logEntry.agent,
            message: input.logEntry.message,
          },
        ].slice(-100)
      : prevLogs;

    const nextHistory: KanbanExecutionHistoryEntry[] =
      statusChanged || input.historyNote
        ? [
            ...prevHistory,
            {
              timestamp: now,
              status: effectiveColumn,
              agent: input.assignedAgentName,
              note:
                input.historyNote ||
                `Status updated from ${existing.column_id} to ${effectiveColumn}`,
              attempt,
              failureReason:
                effectiveColumn === "failed"
                  ? input.failureReason ?? existing.failure_reason ?? null
                  : null,
            },
          ].slice(-50)
        : prevHistory;

    const mergedMeta = {
      ...prevMeta,
      ...(input.metadata || {}),
      syncKey: input.syncKey,
      executionStatus: mapColumnToExecStatus(effectiveColumn),
    };

    const startedAt =
      input.startedAt !== undefined
        ? input.startedAt
        : effectiveColumn === "in_progress"
        ? existing.started_at || now
        : existing.started_at;

    const completedAt =
      effectiveColumn === "done"
        ? input.completedAt ?? existing.completed_at ?? now
        : effectiveColumn === "todo" || effectiveColumn === "in_progress"
        ? null
        : existing.completed_at;

    const failureReason =
      effectiveColumn === "failed"
        ? input.failureReason ?? existing.failure_reason ?? null
        : effectiveColumn === "done" || effectiveColumn === "todo"
        ? null
        : existing.failure_reason;

    const { rows } = await pool.query(
      `UPDATE kanban_tickets
       SET ticket_key = $2,
           title = $3,
           description = $4,
           column_id = $5,
           workflow_stage = $6,
           priority = $7,
           assigned_agent_slug = $8,
           assigned_agent_name = $9,
           linked_entity_id = COALESCE($10, linked_entity_id),
           parent_task_id = COALESCE($11, parent_task_id),
           depends_on_task_ids = COALESCE($12::jsonb, depends_on_task_ids),
           metadata = $13::jsonb,
           started_at = $14,
           completed_at = $15,
           failure_reason = $16,
           agent_logs = $17::jsonb,
           execution_history = $18::jsonb,
           position = $19,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        existing.id,
        input.ticketKey,
        input.title,
        input.description,
        effectiveColumn,
        input.workflowStage,
        input.priority,
        input.assignedAgentSlug,
        input.assignedAgentName,
        input.linkedEntityId ?? null,
        input.parentTaskId ?? null,
        input.dependsOnTaskIds ? JSON.stringify(input.dependsOnTaskIds) : null,
        JSON.stringify(mergedMeta),
        startedAt,
        completedAt,
        failureReason,
        JSON.stringify(nextLogs),
        JSON.stringify(nextHistory),
        input.position ?? existing.position,
      ]
    );
    return rows[0] as KanbanTicketRecord;
  }

  const initialLogs: KanbanAgentLogEntry[] = input.logEntry
    ? [
        {
          timestamp: input.logEntry.timestamp || now,
          level: input.logEntry.level,
          agent: input.logEntry.agent,
          message: input.logEntry.message,
        },
      ]
    : [];

  const initialHistory: KanbanExecutionHistoryEntry[] = [
    {
      timestamp: now,
      status: input.columnId,
      agent: input.assignedAgentName,
      note: input.historyNote || `Task created in ${input.columnId}`,
      attempt: 1,
      failureReason: input.columnId === "failed" ? input.failureReason ?? null : null,
    },
  ];

  const meta = {
    ...(input.metadata || {}),
    syncKey: input.syncKey,
    executionStatus: mapColumnToExecStatus(input.columnId),
  };

  const startedAt =
    input.startedAt !== undefined
      ? input.startedAt
      : input.columnId === "in_progress"
      ? now
      : null;

  const completedAt =
    input.columnId === "done" ? input.completedAt ?? now : null;

  const failureReason =
    input.columnId === "failed" ? input.failureReason ?? null : null;

  const { rows } = await pool.query(
    `INSERT INTO kanban_tickets (
      project_id, ticket_key, title, description, column_id, workflow_stage, ticket_type,
      priority, assigned_agent_slug, assigned_agent_name, linked_entity_id,
      parent_task_id, depends_on_task_ids, metadata,
      started_at, completed_at, failure_reason, agent_logs, execution_history, retry_count, position
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14::jsonb, $15, $16, $17, $18::jsonb, $19::jsonb, 0, $20)
    RETURNING *`,
    [
      input.projectId,
      input.ticketKey,
      input.title,
      input.description,
      input.columnId,
      input.workflowStage,
      input.ticketType,
      input.priority,
      input.assignedAgentSlug,
      input.assignedAgentName,
      input.linkedEntityId ?? null,
      input.parentTaskId ?? null,
      JSON.stringify(input.dependsOnTaskIds || []),
      JSON.stringify(meta),
      startedAt,
      completedAt,
      failureReason,
      JSON.stringify(initialLogs),
      JSON.stringify(initialHistory),
      input.position ?? 0,
    ]
  );
  return rows[0] as KanbanTicketRecord;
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
  const testCases = tcRes.rows as TestCaseRecord[];
  const rawTickets = ticketRes.rows as KanbanTicketRecord[];

  const summarizeCases = (cases: TestCaseRecord[]) => {
    let passed = 0;
    let failed = 0;
    let blocked = 0;
    let notRun = 0;
    for (const tc of cases) {
      const s = (tc.status || "Not Run").trim().toLowerCase();
      if (s === "passed" || s === "pass") passed++;
      else if (s === "failed" || s === "fail") failed++;
      else if (s === "blocked") blocked++;
      else notRun++;
    }
    return { total: cases.length, passed, failed, blocked, notRun };
  };

  const tickets: KanbanTicketRecord[] = rawTickets.map((ticket) => {
    const syncKey = typeof ticket.metadata?.syncKey === "string" ? ticket.metadata.syncKey : "";
    const linked = testCases.filter((tc) => tc.parent_task_id === ticket.id);
    // For the Test Case Generation activity card, include any unlinked project test cases too
    const effectiveCases =
      syncKey === "activity:test_case_generation"
        ? testCases.filter((tc) => tc.parent_task_id === ticket.id || tc.parent_task_id === null)
        : linked;
    const summary = summarizeCases(effectiveCases);
    return {
      ...ticket,
      depends_on_task_ids: Array.isArray(ticket.depends_on_task_ids)
        ? ticket.depends_on_task_ids
        : [],
      test_case_count: summary.total,
      test_case_summary: summary,
    };
  });

  return {
    project,
    latestScan: (scanRes.rows[0] as CodebaseScanRecord) || null,
    requirements: reqRes.rows as RequirementDocumentRecord[],
    testCases,
    scripts: scriptRes.rows as AutomationScriptRecord[],
    tickets,
    latestRun: testRuns[0] || null,
    testRuns,
    latestReport: (reportRes.rows[0] as QAReportRecord) || null,
    approvals: approvalRes.rows as ApprovalRequestRecord[],
  };
}
