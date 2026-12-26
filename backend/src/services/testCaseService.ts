import { pool } from "../db/pool.js";
import type { TestCaseExecutionStatus, TestCaseRecord } from "../types/index.js";

export const CSV_HEADERS = [
  "Test Case ID",
  "Module / Feature",
  "Test Title",
  "Priority",
  "Preconditions",
  "Test Steps",
  "Test Data",
  "Expected Result",
  "Actual Result",
  "Status",
  "Notes / Bug ID",
] as const;

export interface TestCaseInput {
  code?: string;
  parent_task_id?: string | null;
  module_name: string;
  title: string;
  description?: string;
  priority?: "Critical" | "High" | "Medium" | "Low";
  preconditions?: string[];
  steps?: string[];
  test_data?: string;
  expected_result: string;
  actual_result?: string;
  coverage_area?: string;
  status?: string;
  notes_bug_id?: string;
}

export function normalizeTestCaseStatus(value?: string): TestCaseExecutionStatus {
  const v = (value || "").trim().toLowerCase();
  if (v === "passed" || v === "pass") return "Passed";
  if (v === "failed" || v === "fail") return "Failed";
  if (v === "blocked") return "Blocked";
  return "Not Run";
}

function normalizePriority(value?: string): "Critical" | "High" | "Medium" | "Low" {
  const v = (value || "").trim().toLowerCase();
  if (v === "critical" || v === "p0") return "Critical";
  if (v === "medium" || v === "p2") return "Medium";
  if (v === "low" || v === "p3") return "Low";
  return "High";
}

function splitListField(raw: string): string[] {
  if (!raw.trim()) return [];
  return raw
    .split(/\r?\n|\s*;\s*/)
    .map((s) => s.replace(/^\d+[.)]\s*/, "").trim())
    .filter(Boolean);
}

export async function listTestCases(
  projectId: string,
  moduleName?: string,
  parentTaskId?: string
): Promise<{ testCases: TestCaseRecord[]; modules: string[] }> {
  const allModulesRes = await pool.query(
    `SELECT DISTINCT COALESCE(NULLIF(module_name, ''), NULLIF(scenario, ''), 'General') AS mod
     FROM test_cases
     WHERE project_id = $1
     ORDER BY mod ASC`,
    [projectId]
  );
  const modules = allModulesRes.rows.map((r) => String(r.mod));

  const conditions: string[] = ["project_id = $1"];
  const params: unknown[] = [projectId];

  if (moduleName) {
    params.push(moduleName);
    conditions.push(`(module_name = $${params.length} OR scenario = $${params.length})`);
  }
  if (parentTaskId) {
    params.push(parentTaskId);
    conditions.push(`parent_task_id = $${params.length}`);
  }

  const query = `SELECT * FROM test_cases
    WHERE ${conditions.join(" AND ")}
    ORDER BY module_name ASC, code ASC, created_at ASC`;

  const { rows } = await pool.query(query, params);
  return { testCases: rows as TestCaseRecord[], modules };
}

export async function createTestCase(
  projectId: string,
  input: TestCaseInput
): Promise<TestCaseRecord> {
  const countRes = await pool.query(
    "SELECT COUNT(*)::int AS cnt FROM test_cases WHERE project_id = $1",
    [projectId]
  );
  const nextNum = (countRes.rows[0]?.cnt ?? 0) + 1;
  const code = input.code?.trim() || `TC-${String(nextNum).padStart(3, "0")}`;
  const mod = input.module_name?.trim() || "General";

  const { rows } = await pool.query(
    `INSERT INTO test_cases (
      project_id, parent_task_id, code, module_name, scenario, title, description,
      preconditions, steps, test_data, expected_result, actual_result,
      priority, coverage_area, status, notes_bug_id
    )
    VALUES ($1, $2, $3, $4, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13, $14, $15)
    RETURNING *`,
    [
      projectId,
      input.parent_task_id || null,
      code,
      mod,
      input.title.trim(),
      (input.description || input.title).trim(),
      JSON.stringify(input.preconditions || []),
      JSON.stringify(input.steps || []),
      input.test_data || "",
      input.expected_result.trim(),
      input.actual_result || "",
      normalizePriority(input.priority),
      input.coverage_area || "E2E",
      normalizeTestCaseStatus(input.status),
      input.notes_bug_id || "",
    ]
  );
  return rows[0] as TestCaseRecord;
}

export async function bulkInsertTestCases(
  projectId: string,
  items: TestCaseInput[]
): Promise<TestCaseRecord[]> {
  const created: TestCaseRecord[] = [];
  for (const item of items) {
    if (!item.title?.trim()) continue;
    created.push(await createTestCase(projectId, item));
  }
  return created;
}

export async function updateTestCase(
  projectId: string,
  tcId: string,
  patch: Partial<TestCaseInput>
): Promise<TestCaseRecord | null> {
  const existingRes = await pool.query(
    "SELECT * FROM test_cases WHERE id = $1 AND project_id = $2",
    [tcId, projectId]
  );
  if (!existingRes.rows[0]) return null;
  const cur = existingRes.rows[0] as TestCaseRecord;

  const mod = patch.module_name !== undefined ? patch.module_name.trim() : cur.module_name;

  const { rows } = await pool.query(
    `UPDATE test_cases
     SET code = $3,
         module_name = $4,
         scenario = $4,
         title = $5,
         description = $6,
         preconditions = $7::jsonb,
         steps = $8::jsonb,
         test_data = $9,
         expected_result = $10,
         actual_result = $11,
         priority = $12,
         coverage_area = $13,
         status = $14,
         notes_bug_id = $15
     WHERE id = $1 AND project_id = $2
     RETURNING *`,
    [
      tcId,
      projectId,
      patch.code !== undefined ? patch.code.trim() : cur.code,
      mod,
      patch.title !== undefined ? patch.title.trim() : cur.title,
      patch.description !== undefined ? patch.description : cur.description,
      JSON.stringify(patch.preconditions !== undefined ? patch.preconditions : cur.preconditions),
      JSON.stringify(patch.steps !== undefined ? patch.steps : cur.steps),
      patch.test_data !== undefined ? patch.test_data : cur.test_data,
      patch.expected_result !== undefined ? patch.expected_result : cur.expected_result,
      patch.actual_result !== undefined ? patch.actual_result : cur.actual_result,
      patch.priority !== undefined ? normalizePriority(patch.priority) : cur.priority,
      patch.coverage_area !== undefined ? patch.coverage_area : cur.coverage_area,
      patch.status !== undefined ? normalizeTestCaseStatus(patch.status) : normalizeTestCaseStatus(cur.status),
      patch.notes_bug_id !== undefined ? patch.notes_bug_id : cur.notes_bug_id,
    ]
  );
  return (rows[0] as TestCaseRecord) || null;
}

export async function deleteTestCase(projectId: string, tcId: string): Promise<boolean> {
  const { rowCount } = await pool.query(
    "DELETE FROM test_cases WHERE id = $1 AND project_id = $2",
    [tcId, projectId]
  );
  return (rowCount ?? 0) > 0;
}

// ============================================================================
// CSV EXPORT & IMPORT (RFC-4180)
// ============================================================================
function escapeCsvCell(value: string): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportTestCasesCsv(
  projectId: string,
  moduleName?: string,
  parentTaskId?: string
): Promise<string> {
  const { testCases } = await listTestCases(projectId, moduleName, parentTaskId);
  const lines: string[] = [CSV_HEADERS.map(escapeCsvCell).join(",")];

  for (const tc of testCases) {
    const row = [
      tc.code,
      tc.module_name || tc.scenario || "General",
      tc.title,
      tc.priority,
      (tc.preconditions || []).join("\n"),
      (tc.steps || []).map((s, idx) => `${idx + 1}. ${s}`).join("\n"),
      tc.test_data || "",
      tc.expected_result || "",
      tc.actual_result || "",
      tc.status || "Not Run",
      tc.notes_bug_id || "",
    ];
    lines.push(row.map(escapeCsvCell).join(","));
  }

  return lines.join("\r\n");
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  const cleaned = text.replace(/^\uFEFF/, ""); // Strip UTF-8 BOM if present

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

export async function importTestCasesCsv(
  projectId: string,
  csvText: string
): Promise<TestCaseRecord[]> {
  const rows = parseCsv(csvText);
  if (rows.length < 2) {
    throw new Error("CSV must include a header row and at least one test case row.");
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const colIndex = (candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h.includes(c)));

  const idxCode = colIndex(["test case id", "case id", "id", "code"]);
  const idxModule = colIndex(["module", "feature", "scenario"]);
  const idxTitle = colIndex(["test title", "title", "name"]);
  const idxPriority = colIndex(["priority"]);
  const idxPre = colIndex(["precondition"]);
  const idxSteps = colIndex(["test step", "steps"]);
  const idxData = colIndex(["test data", "data"]);
  const idxExpected = colIndex(["expected"]);
  const idxActual = colIndex(["actual"]);
  const idxStatus = colIndex(["status"]);
  const idxNotes = colIndex(["notes", "bug"]);

  const items: TestCaseInput[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (idx: number) => (idx >= 0 && idx < r.length ? r[idx].trim() : "");
    const title = get(idxTitle);
    if (!title) continue;

    items.push({
      code: get(idxCode) || undefined,
      module_name: get(idxModule) || "General",
      title,
      priority: normalizePriority(get(idxPriority)),
      preconditions: splitListField(get(idxPre)),
      steps: splitListField(get(idxSteps)),
      test_data: get(idxData),
      expected_result: get(idxExpected) || "Verify expected behavior.",
      actual_result: get(idxActual),
      status: get(idxStatus) || "Not Run",
      notes_bug_id: get(idxNotes),
    });
  }

  if (items.length === 0) {
    throw new Error("No valid test case rows with a Test Title were found in the CSV.");
  }

  return bulkInsertTestCases(projectId, items);
}
