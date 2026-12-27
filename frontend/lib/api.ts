export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8008/api";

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

export interface ModelDiscoveryResponse {
  models: DetectedModel[];
  runtimes: DetectedRuntime[];
  orchestratorClients?: OrchestratorClientProfile[];
  activeOrchestratorClient?: OrchestratorClientId;
  recommendedModel: string | null;
  checkedAt: string;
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
  parent_task_id?: string | null;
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
  status: TestCaseExecutionStatus | string;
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

export interface McpCreateResponse {
  connection: McpConnectionRecord;
  token: string;
  endpointUrl: string;
  command: string;
  snippets: {
    http: Record<string, unknown>;
    stdio: Record<string, unknown>;
  };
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
  workflow_stage?: KanbanWorkflowStage | null;
  ticket_type: "scan" | "test_case" | "script" | "run" | "report";
  priority: "Critical" | "High" | "Medium" | "Low";
  assigned_agent_slug: string;
  assigned_agent_name: string;
  linked_entity_id: string | null;
  parent_task_id?: string | null;
  depends_on_task_ids?: string[];
  metadata: Record<string, unknown>;
  started_at?: string | null;
  completed_at?: string | null;
  failure_reason?: string | null;
  agent_logs?: KanbanAgentLogEntry[];
  execution_history?: KanbanExecutionHistoryEntry[];
  retry_count?: number;
  test_case_count?: number;
  test_case_summary?: KanbanTestCaseSummary;
  position: number;
  created_at: string;
  updated_at: string;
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
  results: {
    scriptFileName: string;
    testTitle: string;
    status: "passed" | "failed";
    durationMs: number;
    errorMessage?: string;
    failureCategory?: string;
  }[];
  investigations: {
    scriptFileName: string;
    category: string;
    rootCause: string;
    suggestedFix: string;
    requiresCodeFix: boolean;
  }[];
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

export interface UsageSummaryResponse {
  settings: {
    global_ai_paused: boolean;
    global_daily_token_cap: number;
    orchestrator_client?: OrchestratorClientId;
    updated_at: string;
  };
  today: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    calls: number;
    estimatedUsd: number;
  };
  last7Days: {
    totalTokens: number;
    calls: number;
    estimatedUsd: number;
  };
  byAgent: { agentSlug: string; totalTokens: number; calls: number; estimatedUsd: number }[];
  byProject: {
    projectId: string | null;
    projectName: string;
    totalTokens: number;
    calls: number;
    estimatedUsd: number;
  }[];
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

export interface GitSyncResult {
  synced: boolean;
  pushed: boolean;
  branch: string | null;
  baseBranch: string;
  commitSha: string | null;
  branchUrl: string | null;
  filesChanged: number;
  message: string;
}

export interface ProjectBundle {
  project: ProjectRecord;
  latestScan: CodebaseScanRecord | null;
  requirements: RequirementDocumentRecord[];
  testCases: TestCaseRecord[];
  scripts: AutomationScriptRecord[];
  tickets: KanbanTicketRecord[];
  latestRun: TestRunRecord | null;
  testRuns?: TestRunRecord[];
  latestReport: QAReportRecord | null;
  approvals?: ApprovalRequestRecord[];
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

export interface ExternalRunsSummary {
  totalRuns: number;
  totalTests: number;
  passed: number;
  failed: number;
  skipped: number;
  timedOut: number;
  passRate: number;
  avgDurationMs: number;
  issuesCreated: number;
  issuesPendingApproval: number;
}

export interface HealthResponse {
  status: string;
  stack: {
    database: string;
    backend: string;
    frontend: string;
    orchestration: string;
  };
  databaseConnected: boolean;
  geminiConfigured: boolean;
  globalAiPaused?: boolean;
  model: string;
  activeAgentsCount: number;
  workflowSteps: string[];
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers:
      init?.body instanceof FormData
        ? init.headers
        : { "Content-Type": "application/json", ...(init?.headers || {}) },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) message = errBody.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const qaApi = {
  health: () => apiFetch<HealthResponse>("/health"),
  discoverModels: (refresh = false) =>
    apiFetch<ModelDiscoveryResponse>(`/models${refresh ? "?refresh=true" : ""}`),
  setOrchestratorClient: (
    orchestrator_client: OrchestratorClientId,
    apply_defaults = true
  ) =>
    apiFetch<{
      orchestrator_client: OrchestratorClientId;
      agents: DynamicAgent[];
    }>("/orchestrator-client", {
      method: "POST",
      body: JSON.stringify({ orchestrator_client, apply_defaults }),
    }),
  getUsageSummary: () => apiFetch<UsageSummaryResponse>("/usage/summary"),
  setKillSwitch: (payload: { global_ai_paused?: boolean; global_daily_token_cap?: number }) =>
    apiFetch<{ settings: UsageSummaryResponse["settings"] }>("/usage/kill-switch", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Dynamic Agents
  listAgents: () => apiFetch<{ agents: DynamicAgent[] }>("/agents"),
  createAgent: (payload: {
    name: string;
    role: string;
    stage: AgentStage;
    description: string;
    system_instruction: string;
    model?: string;
    thinking_effort?: ThinkingEffort;
    temperature?: number;
  }) => apiFetch<{ agent: DynamicAgent }>("/agents", { method: "POST", body: JSON.stringify(payload) }),
  updateAgent: (
    id: string,
    payload: Partial<DynamicAgent> & { revision_note?: string }
  ) => apiFetch<{ agent: DynamicAgent }>(`/agents/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  addInstructionRule: (
    agentId: string,
    payload: { title: string; content: string; enabled?: boolean }
  ) =>
    apiFetch<{ agent: DynamicAgent }>(`/agents/${agentId}/instructions`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateInstructionRule: (
    agentId: string,
    ruleId: string,
    payload: { title?: string; content?: string; enabled?: boolean }
  ) =>
    apiFetch<{ agent: DynamicAgent }>(`/agents/${agentId}/instructions/${ruleId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteInstructionRule: (agentId: string, ruleId: string) =>
    apiFetch<{ agent: DynamicAgent }>(`/agents/${agentId}/instructions/${ruleId}`, {
      method: "DELETE",
    }),
  resetAgent: (agentId: string) =>
    apiFetch<{ agent: DynamicAgent }>(`/agents/${agentId}/reset`, { method: "POST" }),
  resetAgentUsage: (agentId: string) =>
    apiFetch<{ agent: DynamicAgent }>(`/agents/${agentId}/reset-usage`, { method: "POST" }),
  deleteCustomAgent: (agentId: string) =>
    apiFetch<{ deleted: boolean }>(`/agents/${agentId}`, { method: "DELETE" }),

  // Projects & 7-Step Workflow
  listProjects: () => apiFetch<{ projects: ProjectRecord[] }>("/projects"),
  createProject: (payload: {
    name: string;
    source_type: ProjectSourceType;
    repo_url?: string;
    branch?: string;
    local_path?: string;
    target_base_url?: string;
    inline_files?: InlineSourceFile[];
    settings?: ProjectSettings;
  }) => apiFetch<{ project: ProjectRecord }>("/projects", { method: "POST", body: JSON.stringify(payload) }),
  getProjectBundle: (projectId: string) => apiFetch<ProjectBundle>(`/projects/${projectId}`),
  updateProject: (
    projectId: string,
    patch: {
      name?: string;
      source_type?: ProjectSourceType;
      repo_url?: string | null;
      branch?: string;
      local_path?: string | null;
      target_base_url?: string;
      settings?: ProjectSettings;
    }
  ) =>
    apiFetch<{ project: ProjectRecord }>(`/projects/${projectId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteProject: (projectId: string) =>
    apiFetch<{ deleted: boolean }>(`/projects/${projectId}`, { method: "DELETE" }),

  scanCodebase: (projectId: string) =>
    apiFetch<{ scan: CodebaseScanRecord }>(`/projects/${projectId}/scan`, { method: "POST" }),

  uploadRequirementText: (
    projectId: string,
    payload: { title: string; doc_type: string; content: string }
  ) =>
    apiFetch<{ document: RequirementDocumentRecord }>(`/projects/${projectId}/requirements`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  uploadRequirementFile: (
    projectId: string,
    formData: FormData
  ) =>
    apiFetch<{ document: RequirementDocumentRecord }>(`/projects/${projectId}/requirements`, {
      method: "POST",
      body: formData,
    }),

  deleteRequirement: (projectId: string, docId: string) =>
    apiFetch<{ deleted: boolean }>(`/projects/${projectId}/requirements/${docId}`, {
      method: "DELETE",
    }),

  listTestCases: (projectId: string, moduleName?: string) => {
    const qs = moduleName ? `?module=${encodeURIComponent(moduleName)}` : "";
    return apiFetch<{ testCases: TestCaseRecord[]; modules: string[] }>(
      `/projects/${projectId}/test-cases${qs}`
    );
  },

  createTestCase: (
    projectId: string,
    payload: {
      code?: string;
      module_name: string;
      title: string;
      priority?: "Critical" | "High" | "Medium" | "Low";
      preconditions?: string[];
      steps?: string[];
      test_data?: string;
      expected_result: string;
      actual_result?: string;
      status?: string;
      notes_bug_id?: string;
    }
  ) =>
    apiFetch<{ testCase: TestCaseRecord }>(`/projects/${projectId}/test-cases`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateTestCase: (projectId: string, tcId: string, patch: Partial<TestCaseRecord>) =>
    apiFetch<{ testCase: TestCaseRecord }>(`/projects/${projectId}/test-cases/${tcId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  deleteTestCase: (projectId: string, tcId: string) =>
    apiFetch<{ deleted: boolean }>(`/projects/${projectId}/test-cases/${tcId}`, {
      method: "DELETE",
    }),

  exportTestCasesCsvUrl: (projectId: string, moduleName?: string) => {
    const qs = moduleName ? `?module=${encodeURIComponent(moduleName)}` : "";
    return `${API_BASE}/projects/${projectId}/test-cases/export.csv${qs}`;
  },

  importTestCasesCsv: (projectId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch<{ importedCount: number; testCases: TestCaseRecord[] }>(
      `/projects/${projectId}/test-cases/import.csv`,
      { method: "POST", body: fd }
    );
  },

  generateTestCases: (projectId: string, opts?: { module_name?: string; append?: boolean }) =>
    apiFetch<{ testCases: TestCaseRecord[] }>(`/projects/${projectId}/test-cases/generate`, {
      method: "POST",
      body: JSON.stringify(opts || {}),
    }),

  generateScripts: (
    projectId: string,
    opts?: {
      module_name?: string;
      task_key?: string;
      branch_name?: string;
      output_target?: "github" | "local_path";
    }
  ) =>
    apiFetch<{ scripts: AutomationScriptRecord[] }>(`/projects/${projectId}/scripts/generate`, {
      method: "POST",
      body: JSON.stringify(opts || {}),
    }),

  syncGitHub: (
    projectId: string,
    opts?: {
      module_name?: string;
      task_key?: string;
      branch_name?: string;
      commit_message?: string;
    }
  ) =>
    apiFetch<{ gitSync: GitSyncResult }>(`/projects/${projectId}/git/sync`, {
      method: "POST",
      body: JSON.stringify(opts || {}),
    }),

  // Per-machine MCP Connections
  listMcpConnections: () =>
    apiFetch<{
      connections: McpConnectionRecord[];
      endpointUrl: string;
      backendRoot: string;
    }>("/mcp/connections"),

  createMcpConnection: (payload: {
    machine_name: string;
    client_type: "antigravity" | "claude_code" | "cursor" | "codex" | "other";
    project_id?: string | null;
  }) =>
    apiFetch<McpCreateResponse>("/mcp/connections", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  revokeMcpConnection: (id: string) =>
    apiFetch<{ connection: McpConnectionRecord }>(`/mcp/connections/${id}/revoke`, {
      method: "POST",
    }),

  deleteMcpConnection: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/mcp/connections/${id}`, { method: "DELETE" }),

  populateKanban: (projectId: string) =>
    apiFetch<{ tickets: KanbanTicketRecord[] }>(`/projects/${projectId}/kanban/populate`, {
      method: "POST",
    }),

  moveKanbanTicket: (projectId: string, ticketId: string, column_id: KanbanColumnId) =>
    apiFetch<{ ticket: KanbanTicketRecord }>(`/projects/${projectId}/kanban/${ticketId}`, {
      method: "PATCH",
      body: JSON.stringify({ column_id }),
    }),

  retryKanbanTicket: (projectId: string, ticketId: string) =>
    apiFetch<{ ticket: KanbanTicketRecord }>(`/projects/${projectId}/kanban/${ticketId}/retry`, {
      method: "POST",
    }),

  executeAndReport: (projectId: string) =>
    apiFetch<{ testRun: TestRunRecord; qaReport: QAReportRecord; tickets: KanbanTicketRecord[] }>(
      `/projects/${projectId}/execute`,
      { method: "POST" }
    ),

  toggleIssueApproval: (
    projectId: string,
    reportId: string,
    issueId: string,
    approved: boolean
  ) =>
    apiFetch<{ report: QAReportRecord }>(
      `/projects/${projectId}/reports/${reportId}/issues/${issueId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ approved }),
      }
    ),

  resolveApproval: (
    projectId: string,
    approvalId: string,
    status: "APPROVED" | "REJECTED",
    reviewer_note = ""
  ) =>
    apiFetch<{ approval: ApprovalRequestRecord }>(
      `/projects/${projectId}/approvals/${approvalId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ status, reviewer_note }),
      }
    ),

  approveAndResume: (projectId: string, approvalId: string, reviewer_note = "") =>
    apiFetch<{ resumed: boolean; bundle: ProjectBundle }>(
      `/projects/${projectId}/approvals/${approvalId}/approve-and-resume`,
      {
        method: "POST",
        body: JSON.stringify({ reviewer_note }),
      }
    ),

  publishGitHubIssue: (projectId: string, reportId: string, issueId: string) =>
    apiFetch<{ report: QAReportRecord; publishedUrl: string; issueNumber: number }>(
      `/projects/${projectId}/reports/${reportId}/issues/${issueId}/publish`,
      { method: "POST", body: JSON.stringify({}) }
    ),

  artifactUrl: (projectId: string, relativePath: string) =>
    `${API_BASE}/projects/${projectId}/artifact?path=${encodeURIComponent(relativePath)}`,

  runFullPipeline: (projectId: string) =>
    apiFetch<{ workflowRunId: string; bundle: ProjectBundle }>(
      `/projects/${projectId}/run-pipeline`,
      { method: "POST" }
    ),

  // External Playwright Integration & Runs
  getPlaywrightIntegration: (projectId: string) =>
    apiFetch<{ integration: PlaywrightIntegrationConfig }>(
      `/projects/${projectId}/playwright-integration`
    ),

  updatePlaywrightIntegration: (
    projectId: string,
    patch: {
      enabled?: boolean;
      github_repo?: string | null;
      github_token?: string | null;
      auto_create_issues?: boolean;
      require_manual_approval?: boolean;
    }
  ) =>
    apiFetch<{ integration: PlaywrightIntegrationConfig }>(
      `/projects/${projectId}/playwright-integration`,
      {
        method: "PUT",
        body: JSON.stringify(patch),
      }
    ),

  rotatePlaywrightToken: (projectId: string) =>
    apiFetch<{ integration: PlaywrightIntegrationConfig; token: string }>(
      `/projects/${projectId}/playwright-integration/token`,
      { method: "POST" }
    ),

  listExternalRuns: (projectId: string) =>
    apiFetch<{ summary: ExternalRunsSummary; runs: ExternalTestRunRecord[] }>(
      `/projects/${projectId}/external-runs`
    ),

  getExternalRunDetail: (projectId: string, runId: string) =>
    apiFetch<{ run: ExternalTestRunRecord; results: ExternalTestResultRecord[] }>(
      `/projects/${projectId}/external-runs/${runId}`
    ),

  externalArtifactUrl: (projectId: string, runId: string, fileName: string) =>
    `${API_BASE}/projects/${projectId}/external-runs/${runId}/artifacts/${encodeURIComponent(
      fileName
    )}`,

  approveExternalIssue: (
    projectId: string,
    runId: string,
    resultId: string,
    githubToken?: string
  ) =>
    apiFetch<{ result: ExternalTestResultRecord; duplicate: boolean }>(
      `/projects/${projectId}/external-runs/${runId}/results/${resultId}/issue/approve`,
      {
        method: "POST",
        body: JSON.stringify(githubToken ? { github_token: githubToken } : {}),
      }
    ),

  rejectExternalIssue: (projectId: string, runId: string, resultId: string) =>
    apiFetch<{ result: ExternalTestResultRecord }>(
      `/projects/${projectId}/external-runs/${runId}/results/${resultId}/issue/reject`,
      { method: "POST", body: JSON.stringify({}) }
    ),
};
