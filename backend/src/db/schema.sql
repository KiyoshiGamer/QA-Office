-- QA-Office PERN Stack PostgreSQL Schema

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  stage TEXT NOT NULL,
  description TEXT NOT NULL,
  default_instruction TEXT NOT NULL,
  system_instruction TEXT NOT NULL,
  additional_instructions JSONB NOT NULL DEFAULT '[]'::jsonb,
  instruction_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  model TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
  thinking_effort TEXT NOT NULL DEFAULT 'medium',
  temperature REAL NOT NULL DEFAULT 0.2,
  max_output_tokens INTEGER NOT NULL DEFAULT 4096,
  max_input_chars INTEGER NOT NULL DEFAULT 32000,
  max_retries INTEGER NOT NULL DEFAULT 2,
  timeout_ms INTEGER NOT NULL DEFAULT 45000,
  daily_token_budget INTEGER NOT NULL DEFAULT 200000,
  require_human_review BOOLEAN NOT NULL DEFAULT false,
  require_human_approval BOOLEAN NOT NULL DEFAULT false,
  allow_auto_repair BOOLEAN NOT NULL DEFAULT true,
  stop_on_failure BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_custom BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe guardrail & HITL migrations for existing agents table
ALTER TABLE agents ADD COLUMN IF NOT EXISTS thinking_effort TEXT NOT NULL DEFAULT 'medium';
ALTER TABLE agents ADD COLUMN IF NOT EXISTS max_output_tokens INTEGER NOT NULL DEFAULT 4096;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS max_input_chars INTEGER NOT NULL DEFAULT 32000;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS max_retries INTEGER NOT NULL DEFAULT 2;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS timeout_ms INTEGER NOT NULL DEFAULT 45000;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS daily_token_budget INTEGER NOT NULL DEFAULT 200000;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS require_human_review BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS require_human_approval BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS allow_auto_repair BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS stop_on_failure BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS token_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  agent_id UUID REFERENCES agents(id) ON DELETE CASCADE,
  agent_slug TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE token_usage_logs ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES projects(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY DEFAULT 'default',
  global_ai_paused BOOLEAN NOT NULL DEFAULT false,
  global_daily_token_cap INTEGER NOT NULL DEFAULT 1000000,
  orchestrator_client TEXT NOT NULL DEFAULT 'antigravity',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS orchestrator_client TEXT NOT NULL DEFAULT 'antigravity';

INSERT INTO system_settings (key, global_ai_paused, global_daily_token_cap)
VALUES ('default', false, 1000000)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  agent_name TEXT NOT NULL,
  stage TEXT NOT NULL,
  approval_type TEXT NOT NULL DEFAULT 'approval',
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  reviewer_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'github',
  repo_url TEXT,
  branch TEXT NOT NULL DEFAULT 'main',
  local_path TEXT,
  target_base_url TEXT NOT NULL DEFAULT 'http://localhost:3000',
  inline_files JSONB NOT NULL DEFAULT '[]'::jsonb,
  current_step INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'CONNECTED',
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE projects ADD COLUMN IF NOT EXISTS settings JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS codebase_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  file_count INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL,
  tech_stack JSONB NOT NULL DEFAULT '[]'::jsonb,
  frontend_components JSONB NOT NULL DEFAULT '[]'::jsonb,
  backend_routes JSONB NOT NULL DEFAULT '[]'::jsonb,
  api_endpoints JSONB NOT NULL DEFAULT '[]'::jsonb,
  database_models JSONB NOT NULL DEFAULT '[]'::jsonb,
  auth_mechanisms JSONB NOT NULL DEFAULT '[]'::jsonb,
  existing_features JSONB NOT NULL DEFAULT '[]'::jsonb,
  risk_areas JSONB NOT NULL DEFAULT '[]'::jsonb,
  file_tree JSONB NOT NULL DEFAULT '[]'::jsonb,
  instructions_snapshot TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS requirements_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  doc_type TEXT NOT NULL DEFAULT 'SRS',
  file_name TEXT,
  mime_type TEXT,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS test_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  module_name TEXT NOT NULL DEFAULT 'General',
  scenario TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  preconditions JSONB NOT NULL DEFAULT '[]'::jsonb,
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  test_data TEXT NOT NULL DEFAULT '',
  expected_result TEXT NOT NULL,
  actual_result TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'High',
  coverage_area TEXT NOT NULL DEFAULT 'E2E',
  status TEXT NOT NULL DEFAULT 'Not Run',
  notes_bug_id TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe migrations for existing databases
ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS module_name TEXT NOT NULL DEFAULT 'General';
ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS test_data TEXT NOT NULL DEFAULT '';
ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS actual_result TEXT NOT NULL DEFAULT '';
ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS notes_bug_id TEXT NOT NULL DEFAULT '';

-- Normalize legacy test case execution statuses to Passed / Failed / Blocked / Not Run
UPDATE test_cases SET status = 'Passed' WHERE LOWER(TRIM(status)) = 'pass';
UPDATE test_cases SET status = 'Failed' WHERE LOWER(TRIM(status)) = 'fail';
UPDATE test_cases SET status = 'Not Run' WHERE status IS NULL OR TRIM(status) = '' OR LOWER(TRIM(status)) = 'in progress';

CREATE TABLE IF NOT EXISTS mcp_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_name TEXT NOT NULL,
  client_type TEXT NOT NULL DEFAULT 'antigravity',
  token_hash TEXT UNIQUE NOT NULL,
  token_prefix TEXT NOT NULL,
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  last_seen_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS automation_scripts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  test_case_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  file_name TEXT NOT NULL,
  script_type TEXT NOT NULL DEFAULT 'spec',
  framework TEXT NOT NULL DEFAULT 'playwright',
  code TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kanban_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  ticket_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  column_id TEXT NOT NULL DEFAULT 'todo',
  workflow_stage TEXT,
  ticket_type TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'High',
  assigned_agent_slug TEXT NOT NULL,
  assigned_agent_name TEXT NOT NULL,
  linked_entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  failure_reason TEXT,
  agent_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  execution_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  retry_count INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe migrations for task-status Kanban columns and execution tracking
ALTER TABLE kanban_tickets ADD COLUMN IF NOT EXISTS workflow_stage TEXT;
ALTER TABLE kanban_tickets ADD COLUMN IF NOT EXISTS parent_task_id UUID REFERENCES kanban_tickets(id) ON DELETE SET NULL;
ALTER TABLE kanban_tickets ADD COLUMN IF NOT EXISTS depends_on_task_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE kanban_tickets ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
ALTER TABLE kanban_tickets ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
ALTER TABLE kanban_tickets ADD COLUMN IF NOT EXISTS failure_reason TEXT;
ALTER TABLE kanban_tickets ADD COLUMN IF NOT EXISTS agent_logs JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE kanban_tickets ADD COLUMN IF NOT EXISTS execution_history JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE kanban_tickets ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0;

-- Link test cases to their parent Kanban task (added after kanban_tickets exists)
ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS parent_task_id UUID REFERENCES kanban_tickets(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_test_cases_parent_task ON test_cases(parent_task_id);

-- Migrate any legacy workflow-stage column_id values into the 4 task-status columns
UPDATE kanban_tickets
SET
  workflow_stage = COALESCE(workflow_stage, column_id),
  column_id = CASE
    WHEN metadata->>'executionStatus' IN ('running', 'in_progress') THEN 'in_progress'
    WHEN metadata->>'executionStatus' = 'failed' THEN 'failed'
    WHEN metadata->>'executionStatus' = 'pending' THEN 'todo'
    ELSE 'done'
  END,
  completed_at = CASE
    WHEN metadata->>'executionStatus' IN ('running', 'in_progress', 'failed', 'pending') THEN completed_at
    ELSE COALESCE(completed_at, updated_at, created_at)
  END,
  failure_reason = CASE
    WHEN metadata->>'executionStatus' = 'failed' THEN COALESCE(failure_reason, metadata->>'errorMessage', description)
    ELSE failure_reason
  END
WHERE column_id IN ('codebase', 'planning', 'automation', 'execution', 'review');

CREATE TABLE IF NOT EXISTS test_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'COMPLETED',
  execution_mode TEXT NOT NULL DEFAULT 'diagnostic_runner',
  total_tests INTEGER NOT NULL DEFAULT 0,
  passed_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  retries_used INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  results JSONB NOT NULL DEFAULT '[]'::jsonb,
  investigations JSONB NOT NULL DEFAULT '[]'::jsonb,
  execution_log TEXT NOT NULL DEFAULT '',
  artifacts JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE test_runs ADD COLUMN IF NOT EXISTS execution_log TEXT NOT NULL DEFAULT '';
ALTER TABLE test_runs ADD COLUMN IF NOT EXISTS artifacts JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS qa_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  test_run_id UUID REFERENCES test_runs(id) ON DELETE SET NULL,
  executive_summary TEXT NOT NULL,
  release_readiness TEXT NOT NULL DEFAULT 'CONDITIONAL',
  coverage_score INTEGER NOT NULL DEFAULT 0,
  findings JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
  staged_github_issues JSONB NOT NULL DEFAULT '[]'::jsonb,
  human_approval_required BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workflow_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'RUNNING',
  current_step INTEGER NOT NULL DEFAULT 1,
  step_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_codebase_scans_project ON codebase_scans(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_requirements_project ON requirements_documents(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_test_cases_project ON test_cases(project_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_scripts_project ON automation_scripts(project_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_kanban_project ON kanban_tickets(project_id, column_id, position ASC);
CREATE INDEX IF NOT EXISTS idx_test_runs_project ON test_runs(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_qa_reports_project ON qa_reports(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mcp_connections_token_hash ON mcp_connections(token_hash);
CREATE INDEX IF NOT EXISTS idx_token_usage_agent_day ON token_usage_logs(agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_approval_requests_project ON approval_requests(project_id, status, created_at DESC);

-- External Playwright Execution Integration
CREATE TABLE IF NOT EXISTS playwright_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID UNIQUE NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT false,
  token_hash TEXT UNIQUE,
  token_prefix TEXT,
  github_repo TEXT,
  auto_create_issues BOOLEAN NOT NULL DEFAULT false,
  require_manual_approval BOOLEAN NOT NULL DEFAULT true,
  token_rotated_at TIMESTAMPTZ,
  last_received_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE playwright_integrations ADD COLUMN IF NOT EXISTS github_token TEXT;

CREATE TABLE IF NOT EXISTS external_test_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  run_key TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'cli',
  status TEXT NOT NULL DEFAULT 'COMPLETED',
  total_tests INTEGER NOT NULL DEFAULT 0,
  passed_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  timed_out_count INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  environment JSONB NOT NULL DEFAULT '{}'::jsonb,
  github_repo TEXT,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id, run_key)
);

CREATE TABLE IF NOT EXISTS external_test_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES external_test_runs(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  test_key TEXT NOT NULL,
  title TEXT NOT NULL,
  full_title TEXT NOT NULL,
  file_path TEXT NOT NULL,
  line INTEGER,
  browser TEXT NOT NULL DEFAULT '',
  project_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  retry INTEGER NOT NULL DEFAULT 0,
  expected_result TEXT,
  actual_result TEXT,
  error_message TEXT,
  error_stack TEXT,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  failure_classification TEXT,
  classification_reason TEXT,
  classification_confidence REAL,
  fingerprint TEXT,
  github_issue_status TEXT NOT NULL DEFAULT 'none',
  github_issue_number INTEGER,
  github_issue_url TEXT,
  github_issue_title TEXT,
  github_issue_body TEXT,
  github_issue_labels JSONB NOT NULL DEFAULT '[]'::jsonb,
  github_issue_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(run_id, test_key)
);

CREATE INDEX IF NOT EXISTS idx_playwright_integrations_token_hash ON playwright_integrations(token_hash);
CREATE INDEX IF NOT EXISTS idx_external_test_runs_project ON external_test_runs(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_external_test_results_run ON external_test_results(run_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_external_test_results_fingerprint ON external_test_results(project_id, fingerprint);
