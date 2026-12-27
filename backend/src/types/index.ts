export type AgentStage =
  | "codebase_scan"
  | "test_planning"
  | "test_automation"
  | "execution_review"
  | "qa_reporting"
  | "custom";

export type ThinkingEffort = "low" | "medium" | "high";

export type OrchestratorClientId =
  | "antigravity"
  | "claude_code"
  | "codex_cli"
  | "gemini_api"
  | "ollama";

export interface OrchestratorModelOption {
  id: string;
  label: string;
}

export interface OrchestratorClientProfile {
  id: OrchestratorClientId;
  label: string;
  available: boolean;
  details: string;
  notes: string[];
  models: OrchestratorModelOption[];
  roleDefaults: Record<AgentStage, { model: string; thinking_effort: ThinkingEffort }>;
}

export type AutomationScriptType =
  | "spec"
  | "page_object"
  | "fixture"
  | "api_client"
  | "data"
  | "util"
  | "config";

export interface AgentInstructionRule {
  id: string;
  title: string;
  content: string;
  enabled: boolean;
  createdAt: string;
}

export interface AgentInstructionRevision {
  version: number;
  systemInstruction: string;
  additionalInstructions: AgentInstructionRule[];
  note: string;
  updatedAt: string;
}

export interface DynamicAgent {
  id: string;
  slug: string;
  name: string;
  role: string;
  stage: AgentStage;
  description: string;
  default_instruction: string;
  system_instruction: string;
  additional_instructions: AgentInstructionRule[];
  instruction_history: AgentInstructionRevision[];
  model: string;
  thinking_effort: ThinkingEffort;
  temperature: number;
  max_output_tokens: number;
  max_input_chars: number;
  max_retries: number;
  timeout_ms: number;
  daily_token_budget: number;
  tokens_used_today?: number;
  require_human_review: boolean;
  require_human_approval: boolean;
  allow_auto_repair: boolean;
  stop_on_failure: boolean;
  is_active: boolean;
  is_custom: boolean;
  created_at: string;
  updated_at: string;
}

export interface DetectedModel {
  id: string;
  label: string;
  provider: "gemini" | "anthropic" | "openai" | "ollama" | "local_openai" | "antigravity";
  available: boolean;
  contextWindow?: number;
  description?: string;
}

export interface DetectedRuntime {
  name: string;
  available: boolean;
  details: string;
}

export interface ApprovalRequestRecord {
  id: string;
  project_id: string;
  agent_id: string | null;
  agent_name: string;
  stage: string;
  approval_type: "review" | "approval";
  title: string;
  summary: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewer_note: string;
  created_at: string;
  resolved_at: string | null;
}

export type ProjectSourceType = "github" | "local_path" | "inline_files";

export interface InlineSourceFile {
  path: string;
  content: string;
}

export interface ProjectSettings {
  description?: string;
  codeOutputTarget?: "github" | "local_path";
  autoScanOnSync?: boolean;
  scanExcludePaths?: string[];
  maxFilesToScan?: number;
  defaultRequirementFormat?: string;
  requireTraceability?: boolean;
  headlessBrowser?: boolean;
  defaultRetries?: number;
  browserTimeoutMs?: number;
  defaultBrowser?: "chromium" | "firefox" | "webkit";
  notifyOnFailure?: boolean;
  notifyOnApproval?: boolean;
  notifyWebhookUrl?: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  source_type: ProjectSourceType;
  repo_url: string | null;
  branch: string;
  local_path: string | null;
  target_base_url: string;
  inline_files: InlineSourceFile[];
  current_step: number;
  status: string;
  settings?: ProjectSettings;
  created_at: string;
  updated_at: string;
}

export interface CodebaseScanRecord {
  id: string;
  project_id: string;
  agent_id: string | null;
  file_count: number;
  summary: string;
  tech_stack: string[];
  frontend_components: { name: string; path: string; purpose: string }[];
  backend_routes: { method: string; path: string; file: string; summary: string }[];
  api_endpoints: { method: string; endpoint: string; authRequired: boolean; description: string }[];
  database_models: { name: string; file: string; fields: string[] }[];
  auth_mechanisms: string[];
  existing_features: string[];
  risk_areas: string[];
  file_tree: string[];
  instructions_snapshot: string | null;
  created_at: string;
}

export interface RequirementDocumentRecord {
  id: string;
  project_id: string;
  title: string;
  doc_type: string;
  file_name: string | null;
  mime_type: string | null;
  content: string;
  created_at: string;
}

export type TestCaseExecutionStatus = "Passed" | "Failed" | "Blocked" | "Not Run";

export interface TestCaseRecord {
  id: string;
  project_id: string;
  parent_task_id: string | null;
  code: string;
  module_name: string;
  scenario: string;
  title: string;
  description: string;
  preconditions: string[];
  steps: string[];
  test_data: string;
  expected_result: string;
  actual_result: string;
  priority: "Critical" | "High" | "Medium" | "Low";
  coverage_area: string;
  status: TestCaseExecutionStatus;
  notes_bug_id: string;
  created_at: string;
}

export interface McpConnectionRecord {
  id: string;
  machine_name: string;
  client_type: string;
  token_prefix: string;
  project_id: string | null;
  last_seen_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface AutomationScriptRecord {
  id: string;
  project_id: string;
  test_case_ids: string[];
  file_name: string;
  script_type: AutomationScriptType;
  framework: string;
  code: string;
  revision: number;
  created_at: string;
  updated_at: string;
}

export type KanbanColumnId = "todo" | "in_progress" | "done" | "failed";

export type KanbanWorkflowStage =
  | "codebase"
  | "planning"
  | "automation"
  | "execution"
  | "review";

export interface KanbanAgentLogEntry {
  timestamp: string;
  level: "info" | "warn" | "error";
  agent: string;
  message: string;
}

export interface KanbanExecutionHistoryEntry {
  timestamp: string;
  status: KanbanColumnId;
  agent: string;
  note: string;
  attempt: number;
  failureReason?: string | null;
}

export interface KanbanTestCaseSummary {
  total: number;
  passed: number;
  failed: number;
  blocked: number;
  notRun: number;
}

export interface KanbanTicketRecord {
  id: string;
  project_id: string;
  ticket_key: string;
  title: string;
  description: string;
  column_id: KanbanColumnId;
  workflow_stage: KanbanWorkflowStage | null;
  ticket_type: "scan" | "test_case" | "script" | "run" | "report";
  priority: "Critical" | "High" | "Medium" | "Low";
  assigned_agent_slug: string;
  assigned_agent_name: string;
  linked_entity_id: string | null;
  parent_task_id: string | null;
  depends_on_task_ids: string[];
  metadata: Record<string, unknown>;
  started_at: string | null;
  completed_at: string | null;
  failure_reason: string | null;
  agent_logs: KanbanAgentLogEntry[];
  execution_history: KanbanExecutionHistoryEntry[];
  retry_count: number;
  test_case_count?: number;
  test_case_summary?: KanbanTestCaseSummary;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface TestExecutionItem {
  scriptFileName: string;
  testTitle: string;
  status: "passed" | "failed";
  durationMs: number;
  errorMessage?: string;
  failureCategory?: "application_bug" | "automation_defect" | "environment_issue";
}

export interface FailureInvestigation {
  scriptFileName: string;
  category: "application_bug" | "automation_defect" | "environment_issue";
  rootCause: string;
  suggestedFix: string;
  requiresCodeFix: boolean;
}

export interface TestRunArtifact {
  name: string;
  relativePath: string;
  kind: "screenshot" | "trace" | "log";
}

export interface TestRunRecord {
  id: string;
  project_id: string;
  status: string;
  execution_mode: "playwright_live" | "diagnostic_runner";
  total_tests: number;
  passed_count: number;
  failed_count: number;
  retries_used: number;
  duration_ms: number;
  results: TestExecutionItem[];
  investigations: FailureInvestigation[];
  execution_log?: string;
  artifacts?: TestRunArtifact[];
  created_at: string;
}

export interface StagedGitHubIssue {
  id: string;
  title: string;
  severity: "Critical" | "High" | "Medium" | "Low";
  labels: string[];
  body: string;
  approved: boolean;
  publishedUrl?: string;
  issueNumber?: number;
}

export interface QAReportRecord {
  id: string;
  project_id: string;
  test_run_id: string | null;
  executive_summary: string;
  release_readiness: "READY" | "CONDITIONAL" | "BLOCKED";
  coverage_score: number;
  findings: { title: string; severity: string; category: string; details: string }[];
  recommendations: string[];
  staged_github_issues: StagedGitHubIssue[];
  human_approval_required: boolean;
  created_at: string;
}

export interface WorkflowStepLog {
  step: number;
  name: string;
  agent: string;
  status: "completed" | "failed" | "skipped";
  message: string;
  timestamp: string;
}

export type ExternalRunSource = "vscode" | "cli" | "ci" | "mcp" | "unknown";

export type ExternalTestStatus = "passed" | "failed" | "skipped" | "timedOut" | "interrupted";

export type FailureClassification =
  | "application_bug"
  | "test_script_error"
  | "environment_issue"
  | "infrastructure_failure";

export type ExternalGitHubIssueStatus =
  | "none"
  | "pending_approval"
  | "created"
  | "duplicate_linked"
  | "rejected"
  | "failed"
  | "skipped";

export interface PlaywrightIntegrationConfig {
  project_id: string;
  enabled: boolean;
  has_token: boolean;
  token_prefix: string | null;
  github_repo: string | null;
  effective_github_repo: string | null;
  auto_create_issues: boolean;
  require_manual_approval: boolean;
  token_rotated_at: string | null;
  last_received_at: string | null;
  endpoint_url: string;
  github_token_configured: boolean;
  has_project_github_token?: boolean;
}

export interface ExternalTestAttachment {
  name: string;
  contentType: string;
  kind: "screenshot" | "trace" | "video" | "other";
  storedFileName?: string;
  originalPath?: string;
  sizeBytes?: number;
}

export interface ExternalRunEnvironment {
  os?: string;
  nodeVersion?: string;
  playwrightVersion?: string;
  branch?: string;
  commitSha?: string;
  ci?: boolean;
  command?: string;
  projects?: string[];
  baseUrl?: string;
}

export interface ExternalTestRunRecord {
  id: string;
  project_id: string;
  run_key: string;
  source: ExternalRunSource;
  status: string;
  total_tests: number;
  passed_count: number;
  failed_count: number;
  skipped_count: number;
  timed_out_count: number;
  duration_ms: number;
  environment: ExternalRunEnvironment;
  github_repo: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  issues_created_count?: number;
  issues_pending_count?: number;
}

export interface ExternalTestResultRecord {
  id: string;
  run_id: string;
  project_id: string;
  test_key: string;
  title: string;
  full_title: string;
  file_path: string;
  line: number | null;
  browser: string;
  project_name: string;
  status: ExternalTestStatus;
  duration_ms: number;
  retry: number;
  expected_result: string | null;
  actual_result: string | null;
  error_message: string | null;
  error_stack: string | null;
  attachments: ExternalTestAttachment[];
  failure_classification: FailureClassification | null;
  classification_reason: string | null;
  classification_confidence: number | null;
  fingerprint: string | null;
  github_issue_status: ExternalGitHubIssueStatus;
  github_issue_number: number | null;
  github_issue_url: string | null;
  github_issue_title: string | null;
  github_issue_body: string | null;
  github_issue_labels: string[];
  github_issue_error: string | null;
  created_at: string;
}
