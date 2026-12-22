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
  temperature REAL NOT NULL DEFAULT 0.2,
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_custom BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
  scenario TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  preconditions JSONB NOT NULL DEFAULT '[]'::jsonb,
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  expected_result TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'High',
  coverage_area TEXT NOT NULL DEFAULT 'E2E',
  status TEXT NOT NULL DEFAULT 'PLANNED',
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
  column_id TEXT NOT NULL,
  ticket_type TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'High',
  assigned_agent_slug TEXT NOT NULL,
  assigned_agent_name TEXT NOT NULL,
  linked_entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
