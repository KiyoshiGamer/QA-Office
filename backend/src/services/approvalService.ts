import { pool } from "../db/pool.js";
import type { ApprovalRequestRecord } from "../types/index.js";

export async function listProjectApprovals(projectId: string): Promise<ApprovalRequestRecord[]> {
  const { rows } = await pool.query(
    `SELECT * FROM approval_requests
     WHERE project_id = $1
     ORDER BY
       CASE status WHEN 'PENDING' THEN 0 ELSE 1 END,
       created_at DESC`,
    [projectId]
  );
  return rows as ApprovalRequestRecord[];
}

export async function createApprovalRequest(input: {
  project_id: string;
  agent_id?: string | null;
  agent_name: string;
  stage: string;
  approval_type: "review" | "approval";
  title: string;
  summary: string;
}): Promise<ApprovalRequestRecord> {
  const { rows } = await pool.query(
    `INSERT INTO approval_requests (
      project_id, agent_id, agent_name, stage, approval_type, title, summary, status
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING')
    RETURNING *`,
    [
      input.project_id,
      input.agent_id || null,
      input.agent_name,
      input.stage,
      input.approval_type,
      input.title,
      input.summary,
    ]
  );
  return rows[0] as ApprovalRequestRecord;
}

export async function resolveApprovalRequest(
  projectId: string,
  approvalId: string,
  status: "APPROVED" | "REJECTED",
  reviewerNote = ""
): Promise<ApprovalRequestRecord | null> {
  const { rows } = await pool.query(
    `UPDATE approval_requests
     SET status = $3,
         reviewer_note = $4,
         resolved_at = NOW()
     WHERE id = $1 AND project_id = $2
     RETURNING *`,
    [approvalId, projectId, status, reviewerNote.trim()]
  );
  return (rows[0] as ApprovalRequestRecord) || null;
}
