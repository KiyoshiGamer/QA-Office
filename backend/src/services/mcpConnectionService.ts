import crypto from "node:crypto";
import { pool } from "../db/pool.js";
import type { McpConnectionRecord } from "../types/index.js";

function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function mapRow(row: Record<string, unknown>): McpConnectionRecord {
  return {
    id: String(row.id),
    machine_name: String(row.machine_name),
    client_type: String(row.client_type),
    token_prefix: String(row.token_prefix),
    project_id: row.project_id ? String(row.project_id) : null,
    last_seen_at: row.last_seen_at ? String(row.last_seen_at) : null,
    revoked_at: row.revoked_at ? String(row.revoked_at) : null,
    created_at: String(row.created_at),
  };
}

export async function listMachineConnections(): Promise<McpConnectionRecord[]> {
  const { rows } = await pool.query(
    "SELECT id, machine_name, client_type, token_prefix, project_id, last_seen_at, revoked_at, created_at FROM mcp_connections ORDER BY created_at DESC"
  );
  return rows.map(mapRow);
}

export async function createMachineConnection(input: {
  machine_name: string;
  client_type?: string;
  project_id?: string | null;
}): Promise<{ connection: McpConnectionRecord; token: string }> {
  const rawToken = `qao_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = hashToken(rawToken);
  const tokenPrefix = `${rawToken.slice(0, 12)}...`;

  const { rows } = await pool.query(
    `INSERT INTO mcp_connections (machine_name, client_type, token_hash, token_prefix, project_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, machine_name, client_type, token_prefix, project_id, last_seen_at, revoked_at, created_at`,
    [
      input.machine_name.trim(),
      (input.client_type || "antigravity").trim(),
      tokenHash,
      tokenPrefix,
      input.project_id || null,
    ]
  );

  return { connection: mapRow(rows[0]), token: rawToken };
}

export async function verifyMachineToken(rawToken: string): Promise<McpConnectionRecord | null> {
  if (!rawToken || !rawToken.trim()) return null;
  const tokenHash = hashToken(rawToken.trim());

  const { rows } = await pool.query(
    `UPDATE mcp_connections
     SET last_seen_at = NOW()
     WHERE token_hash = $1 AND revoked_at IS NULL
     RETURNING id, machine_name, client_type, token_prefix, project_id, last_seen_at, revoked_at, created_at`,
    [tokenHash]
  );

  return rows[0] ? mapRow(rows[0]) : null;
}

export async function revokeMachineConnection(id: string): Promise<McpConnectionRecord | null> {
  const { rows } = await pool.query(
    `UPDATE mcp_connections
     SET revoked_at = NOW()
     WHERE id = $1
     RETURNING id, machine_name, client_type, token_prefix, project_id, last_seen_at, revoked_at, created_at`,
    [id]
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function deleteMachineConnection(id: string): Promise<boolean> {
  const { rowCount } = await pool.query("DELETE FROM mcp_connections WHERE id = $1", [id]);
  return (rowCount ?? 0) > 0;
}
