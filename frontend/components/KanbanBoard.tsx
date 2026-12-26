"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Clock,
  Code2,
  FileSearch,
  FileText,
  History,
  Link2,
  ListChecks,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import type { KanbanColumnId, KanbanTicketRecord } from "../lib/api";

const COLUMNS: {
  id: KanbanColumnId;
  title: string;
  subtitle: string;
  dotColor: string;
  badgeClass: string;
}[] = [
  {
    id: "todo",
    title: "To Do",
    subtitle: "Tasks waiting for an AI agent",
    dotColor: "bg-zinc-400",
    badgeClass: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300 border-zinc-500/30",
  },
  {
    id: "in_progress",
    title: "In Progress",
    subtitle: "Currently being processed by an agent",
    dotColor: "bg-blue-500",
    badgeClass: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30",
  },
  {
    id: "done",
    title: "Done",
    subtitle: "Successfully completed and validated",
    dotColor: "bg-emerald-500",
    badgeClass: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  },
  {
    id: "failed",
    title: "Failed",
    subtitle: "Encountered errors or failed validation",
    dotColor: "bg-rose-500",
    badgeClass: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
  },
];

const STAGE_LABELS: Record<string, string> = {
  codebase: "Codebase",
  planning: "Planning",
  automation: "Automation",
  execution: "Execution",
  review: "Review",
};

function formatTimestamp(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getFailureReason(ticket: KanbanTicketRecord): string | null {
  if (ticket.failure_reason && ticket.failure_reason.trim()) return ticket.failure_reason.trim();
  if (typeof ticket.metadata?.errorMessage === "string" && ticket.metadata.errorMessage.trim()) {
    return ticket.metadata.errorMessage.trim();
  }
  if (typeof ticket.metadata?.rootCause === "string" && ticket.metadata.rootCause.trim()) {
    return ticket.metadata.rootCause.trim();
  }
  if (ticket.column_id === "failed" && ticket.description) {
    return ticket.description;
  }
  return null;
}

interface KanbanBoardProps {
  projectId?: string;
  tickets: KanbanTicketRecord[];
  onMoveTicket: (ticketId: string, columnId: KanbanColumnId) => Promise<void>;
  onRetryTicket?: (ticketId: string) => Promise<void>;
  onSyncBoard?: () => Promise<void>;
  syncing?: boolean;
}

export default function KanbanBoard({
  projectId,
  tickets,
  onMoveTicket,
  onRetryTicket,
  onSyncBoard,
  syncing,
}: KanbanBoardProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const selectedTicket = selectedTicketId
    ? tickets.find((t) => t.id === selectedTicketId) || null
    : null;

  const filteredTickets = tickets.filter((t) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      t.title.toLowerCase().includes(q) ||
      t.ticket_key.toLowerCase().includes(q) ||
      t.assigned_agent_name.toLowerCase().includes(q) ||
      (t.workflow_stage || "").toLowerCase().includes(q) ||
      (t.failure_reason || "").toLowerCase().includes(q)
    );
  });

  const handleMove = async (ticket: KanbanTicketRecord, targetCol: KanbanColumnId) => {
    await onMoveTicket(ticket.id, targetCol);
  };

  const handleRetry = async (ticket: KanbanTicketRecord, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!onRetryTicket) return;
    setRetryingId(ticket.id);
    try {
      await onRetryTicket(ticket.id);
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] px-4 py-3">
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <span className="font-medium text-zinc-900 dark:text-zinc-100">
            {tickets.length} task{tickets.length === 1 ? "" : "s"}
          </span>
          <span>•</span>
          <span>Click any card to inspect agent logs, history, or update status</span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter key, title, agent, or error..."
              className="pl-8 pr-3 py-1.5 text-xs bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 rounded-lg focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600 w-52 sm:w-64"
            />
          </div>

          {onSyncBoard && (
            <button
              type="button"
              onClick={onSyncBoard}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-50 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span>{syncing ? "Syncing..." : "Sync Board"}</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Task-Status Board */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 items-start">
        {COLUMNS.map((col) => {
          const colTickets = filteredTickets.filter((t) => t.column_id === col.id);
          return (
            <div
              key={col.id}
              className="rounded-xl p-3 border border-zinc-200 dark:border-zinc-800/80 bg-zinc-100/70 dark:bg-[#0a0a0a] flex flex-col min-h-[440px]"
            >
              <div className="mb-3 px-0.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${col.dotColor} ${
                        col.id === "in_progress" && colTickets.length > 0 ? "animate-pulse" : ""
                      }`}
                    />
                    <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {col.title}
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400">
                    {colTickets.length}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 mt-0.5">{col.subtitle}</p>
              </div>

              <div className="flex-1 space-y-2.5">
                {colTickets.map((ticket) => {
                  const failureReason = getFailureReason(ticket);
                  const logsCount = ticket.agent_logs?.length || 0;
                  const doneTime =
                    ticket.column_id === "done"
                      ? formatTimestamp(ticket.completed_at || ticket.updated_at)
                      : "";
                  const stageLabel = ticket.workflow_stage
                    ? STAGE_LABELS[ticket.workflow_stage] || ticket.workflow_stage
                    : null;

                  return (
                    <div
                      key={ticket.id}
                      onClick={() => setSelectedTicketId(ticket.id)}
                      className={`group rounded-lg p-3 border bg-white dark:bg-zinc-950 cursor-pointer transition ${
                        ticket.column_id === "failed"
                          ? "border-rose-300/80 dark:border-rose-900/80 hover:border-rose-400 dark:hover:border-rose-700"
                          : ticket.column_id === "in_progress"
                          ? "border-blue-300/80 dark:border-blue-900/80 hover:border-blue-400 dark:hover:border-blue-700"
                          : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600"
                      }`}
                    >
                      {/* Card Header */}
                      <div className="flex items-center justify-between gap-1.5 mb-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {ticket.ticket_type === "scan" && (
                            <FileSearch className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          )}
                          {ticket.ticket_type === "test_case" && (
                            <FileText className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                          )}
                          {ticket.ticket_type === "script" && (
                            <Code2 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          )}
                          {ticket.ticket_type === "run" && (
                            <Activity className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                          )}
                          {ticket.ticket_type === "report" && (
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          )}
                          <span className="text-[11px] font-mono font-medium text-zinc-500 dark:text-zinc-400 truncate">
                            {ticket.ticket_key}
                          </span>
                          {stageLabel && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 border border-zinc-200/80 dark:border-zinc-800 shrink-0">
                              {stageLabel}
                            </span>
                          )}
                        </div>

                        <span
                          className={`text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                            ticket.priority === "Critical"
                              ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                              : ticket.priority === "High"
                              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                              : ticket.priority === "Medium"
                              ? "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                              : "bg-zinc-500/15 text-zinc-500 dark:text-zinc-400"
                          }`}
                        >
                          {ticket.priority}
                        </span>
                      </div>

                      {/* Title */}
                      <h4 className="text-xs font-medium text-zinc-900 dark:text-zinc-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 leading-snug line-clamp-2 transition">
                        {ticket.title}
                      </h4>

                      {/* Linked Generated Test Cases Counter (for Test Case Generation / parent tasks) */}
                      {((ticket.test_case_count || 0) > 0 || ticket.ticket_type === "test_case") && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 font-medium">
                            <ListChecks className="w-3 h-3 shrink-0" />
                            <span>
                              {ticket.test_case_count || 0} test case
                              {(ticket.test_case_count || 0) === 1 ? "" : "s"}
                            </span>
                          </span>
                          {ticket.test_case_summary && ticket.test_case_summary.passed > 0 && (
                            <span className="text-emerald-600 dark:text-emerald-400 font-mono">
                              {ticket.test_case_summary.passed}P
                            </span>
                          )}
                          {ticket.test_case_summary && ticket.test_case_summary.failed > 0 && (
                            <span className="text-rose-600 dark:text-rose-400 font-mono">
                              {ticket.test_case_summary.failed}F
                            </span>
                          )}
                          {ticket.test_case_summary && ticket.test_case_summary.blocked > 0 && (
                            <span className="text-amber-600 dark:text-amber-400 font-mono">
                              {ticket.test_case_summary.blocked}B
                            </span>
                          )}
                        </div>
                      )}

                      {/* Git Branch Badge */}
                      {typeof ticket.metadata?.gitBranch === "string" && (
                        <div className="mt-1.5 text-[10px] font-mono text-blue-600 dark:text-blue-400 truncate">
                          <span className="px-1.5 py-0.5 rounded bg-blue-500/10 border border-blue-500/20 truncate inline-block max-w-full">
                            {ticket.metadata.gitBranch}
                          </span>
                        </div>
                      )}

                      {/* Failed Task: Failure Reason + Log Indicator + Retry Action */}
                      {ticket.column_id === "failed" && (
                        <div className="mt-2 space-y-2">
                          {failureReason && (
                            <div className="rounded-md bg-rose-500/10 border border-rose-500/20 px-2 py-1.5 text-[11px] text-rose-700 dark:text-rose-300 leading-snug line-clamp-2">
                              <span className="font-semibold">Failure: </span>
                              {failureReason}
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-[10px] text-zinc-500 dark:text-zinc-400">
                              <Terminal className="w-3 h-3" />
                              <span>
                                {logsCount > 0 ? `${logsCount} log${logsCount === 1 ? "" : "s"}` : "View logs"}
                              </span>
                            </span>

                            {onRetryTicket && (
                              <button
                                type="button"
                                onClick={(e) => handleRetry(ticket, e)}
                                disabled={retryingId === ticket.id}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 transition"
                              >
                                <RotateCcw
                                  className={`w-3 h-3 ${retryingId === ticket.id ? "animate-spin" : ""}`}
                                />
                                <span>{retryingId === ticket.id ? "Retrying..." : "Retry"}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Done Task: Completion Timestamp */}
                      {ticket.column_id === "done" && doneTime && (
                        <div className="mt-2 flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span className="truncate">Completed {doneTime}</span>
                        </div>
                      )}

                      {/* In Progress Indicator */}
                      {ticket.column_id === "in_progress" && (
                        <div className="mt-2 flex items-center gap-1.5 text-[10px] text-blue-600 dark:text-blue-400 font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                          <span>Agent processing...</span>
                        </div>
                      )}

                      {/* Card Footer: Assigned Agent + Retry Count */}
                      <div className="mt-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between gap-2 text-[10px]">
                        <span
                          className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-400 truncate"
                          title={ticket.assigned_agent_name}
                        >
                          <Bot className="w-3 h-3 shrink-0 text-zinc-400 dark:text-zinc-500" />
                          <span className="truncate">{ticket.assigned_agent_name}</span>
                        </span>

                        {(ticket.retry_count || 0) > 0 && (
                          <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                            Retry #{ticket.retry_count}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {colTickets.length === 0 && (
                  <div className="h-24 border border-dashed border-zinc-300 dark:border-zinc-800 rounded-lg flex items-center justify-center text-[11px] text-zinc-500 text-center px-3">
                    No tasks
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Ticket Inspection Modal */}
      {selectedTicket && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setSelectedTicketId(null)}
        >
          <div
            className="bg-white dark:bg-[#0a0a0a] rounded-xl max-w-2xl w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded font-mono text-xs font-semibold bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200">
                  {selectedTicket.ticket_key}
                </span>
                {(() => {
                  const colMeta = COLUMNS.find((c) => c.id === selectedTicket.column_id);
                  return (
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                        colMeta?.badgeClass || "bg-zinc-500/15 text-zinc-400 border-zinc-700"
                      }`}
                    >
                      {colMeta?.title || selectedTicket.column_id}
                    </span>
                  );
                })()}
                {selectedTicket.workflow_stage && (
                  <span className="text-[11px] text-zinc-500">
                    • {STAGE_LABELS[selectedTicket.workflow_stage] || selectedTicket.workflow_stage}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicketId(null)}
                className="text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 p-1 rounded-md transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div>
                <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  {selectedTicket.title}
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1.5 leading-relaxed whitespace-pre-line">
                  {selectedTicket.description}
                </p>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-zinc-50 dark:bg-zinc-950 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs">
                <div>
                  <span className="text-zinc-500 block text-[11px]">Assigned Agent</span>
                  <span className="font-medium text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-1 mt-0.5">
                    <Bot className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span className="truncate">{selectedTicket.assigned_agent_name}</span>
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[11px]">Priority</span>
                  <span className="font-medium text-zinc-900 dark:text-zinc-100 block mt-0.5">
                    {selectedTicket.priority}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[11px]">
                    {selectedTicket.column_id === "done" ? "Completed At" : "Last Updated"}
                  </span>
                  <span className="font-medium text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-1 mt-0.5">
                    <Clock className="w-3 h-3 text-zinc-400 shrink-0" />
                    <span>
                      {formatTimestamp(
                        selectedTicket.column_id === "done"
                          ? selectedTicket.completed_at || selectedTicket.updated_at
                          : selectedTicket.updated_at
                      ) || "—"}
                    </span>
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[11px]">Retries</span>
                  <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100 block mt-0.5">
                    {selectedTicket.retry_count || 0}
                  </span>
                </div>
              </div>

              {/* Task Dependencies */}
              {Array.isArray(selectedTicket.depends_on_task_ids) &&
                selectedTicket.depends_on_task_ids.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Depends on:</span>
                    </span>
                    {selectedTicket.depends_on_task_ids.map((depId) => {
                      const dep = tickets.find((t) => t.id === depId);
                      return (
                        <button
                          key={depId}
                          type="button"
                          onClick={() => dep && setSelectedTicketId(dep.id)}
                          className="px-2 py-0.5 rounded font-mono text-[11px] bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-600 transition"
                        >
                          {dep ? `${dep.ticket_key} (${dep.column_id.replace("_", " ")})` : depId.slice(0, 8)}
                        </button>
                      );
                    })}
                  </div>
                )}

              {/* Linked Generated Test Cases Panel (independent execution statuses) */}
              {((selectedTicket.test_case_count || 0) > 0 ||
                selectedTicket.ticket_type === "test_case") && (
                <div className="rounded-lg border border-blue-500/25 bg-blue-500/5 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <ListChecks className="w-4 h-4 text-blue-500 shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Generated Test Cases ({selectedTicket.test_case_count || 0})
                        </div>
                        <p className="text-[11px] text-zinc-500">
                          Test case execution results are tracked independently in the Test Cases module.
                        </p>
                      </div>
                    </div>

                    {projectId && (
                      <Link
                        href={`/projects/${projectId}/test-cases?taskId=${selectedTicket.id}`}
                        onClick={() => setSelectedTicketId(null)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 transition shrink-0"
                      >
                        <span>Open Test Cases</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </div>

                  {selectedTicket.test_case_summary && (
                    <div className="grid grid-cols-4 gap-2 pt-1 text-center text-[11px]">
                      <div className="rounded-md bg-emerald-500/10 border border-emerald-500/20 py-1.5">
                        <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                          {selectedTicket.test_case_summary.passed}
                        </div>
                        <div className="text-[10px] text-zinc-500">Passed</div>
                      </div>
                      <div className="rounded-md bg-rose-500/10 border border-rose-500/20 py-1.5">
                        <div className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                          {selectedTicket.test_case_summary.failed}
                        </div>
                        <div className="text-[10px] text-zinc-500">Failed</div>
                      </div>
                      <div className="rounded-md bg-amber-500/10 border border-amber-500/20 py-1.5">
                        <div className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                          {selectedTicket.test_case_summary.blocked}
                        </div>
                        <div className="text-[10px] text-zinc-500">Blocked</div>
                      </div>
                      <div className="rounded-md bg-zinc-500/10 border border-zinc-500/20 py-1.5">
                        <div className="font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                          {selectedTicket.test_case_summary.notRun}
                        </div>
                        <div className="text-[10px] text-zinc-500">Not Run</div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Failure Reason & Retry Banner */}
              {selectedTicket.column_id === "failed" && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                          Failure Reason
                        </div>
                        <p className="text-xs text-rose-700/90 dark:text-rose-200/90 mt-0.5 whitespace-pre-wrap break-words">
                          {getFailureReason(selectedTicket) || "Task execution failed."}
                        </p>
                      </div>
                    </div>

                    {onRetryTicket && (
                      <button
                        type="button"
                        onClick={() => handleRetry(selectedTicket)}
                        disabled={retryingId === selectedTicket.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50 shrink-0 transition"
                      >
                        <RotateCcw
                          className={`w-3.5 h-3.5 ${
                            retryingId === selectedTicket.id ? "animate-spin" : ""
                          }`}
                        />
                        <span>
                          {retryingId === selectedTicket.id ? "Retrying..." : "Retry (Move to To Do)"}
                        </span>
                      </button>
                    )}
                  </div>

                  {typeof selectedTicket.metadata?.suggestedFix === "string" && (
                    <div className="text-[11px] text-rose-700/80 dark:text-rose-300/80 pt-2 border-t border-rose-500/20">
                      <span className="font-semibold">Suggested Fix: </span>
                      {selectedTicket.metadata.suggestedFix}
                    </div>
                  )}
                </div>
              )}

              {/* Agent Logs */}
              {((selectedTicket.agent_logs && selectedTicket.agent_logs.length > 0) ||
                typeof selectedTicket.metadata?.executionLogExcerpt === "string") && (
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    <Terminal className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Agent Logs</span>
                  </div>
                  <div className="p-3 bg-zinc-950 text-zinc-200 border border-zinc-800 rounded-lg text-[11px] font-mono overflow-x-auto max-h-48 overflow-y-auto space-y-1.5">
                    {selectedTicket.agent_logs && selectedTicket.agent_logs.length > 0 ? (
                      selectedTicket.agent_logs.map((entry, idx) => (
                        <div key={idx} className="leading-relaxed">
                          <span className="text-zinc-500">
                            [{formatTimestamp(entry.timestamp)}]
                          </span>{" "}
                          <span
                            className={
                              entry.level === "error"
                                ? "text-rose-400 font-semibold"
                                : entry.level === "warn"
                                ? "text-amber-400 font-semibold"
                                : "text-emerald-400"
                            }
                          >
                            {entry.level.toUpperCase()}
                          </span>{" "}
                          <span className="text-zinc-400">({entry.agent}):</span>{" "}
                          <span className="text-zinc-200 whitespace-pre-wrap">{entry.message}</span>
                        </div>
                      ))
                    ) : (
                      <pre className="whitespace-pre-wrap">
                        {String(selectedTicket.metadata?.executionLogExcerpt || "")}
                      </pre>
                    )}
                  </div>
                </div>
              )}

              {/* Execution History */}
              {selectedTicket.execution_history && selectedTicket.execution_history.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    <History className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Execution History ({selectedTicket.execution_history.length})</span>
                  </div>
                  <div className="space-y-1.5 bg-zinc-50 dark:bg-zinc-950 p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 max-h-44 overflow-y-auto">
                    {selectedTicket.execution_history
                      .slice()
                      .reverse()
                      .map((item, idx) => {
                        const colMeta = COLUMNS.find((c) => c.id === item.status);
                        return (
                          <div
                            key={idx}
                            className="flex flex-wrap items-center justify-between gap-2 text-[11px] pb-1.5 last:pb-0 border-b last:border-b-0 border-zinc-200/70 dark:border-zinc-800/70"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  colMeta?.dotColor || "bg-zinc-400"
                                }`}
                              />
                              <span className="font-medium text-zinc-800 dark:text-zinc-200 shrink-0">
                                {colMeta?.title || item.status}
                              </span>
                              <span className="text-zinc-500 dark:text-zinc-400 truncate">
                                {item.note}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                              Attempt #{item.attempt} • {formatTimestamp(item.timestamp)}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {typeof selectedTicket.metadata?.codeSnippet === "string" && (
                <div>
                  <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Generated Playwright Script
                  </div>
                  <pre className="p-3.5 bg-zinc-950 text-zinc-200 border border-zinc-800 rounded-lg text-[11px] font-mono overflow-x-auto leading-relaxed">
                    {selectedTicket.metadata.codeSnippet}
                  </pre>
                </div>
              )}

              {Array.isArray(selectedTicket.metadata?.steps) && (
                <div>
                  <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Test Steps
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-xs text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-950 p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800">
                    {(selectedTicket.metadata.steps as string[]).map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Status Controls */}
              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-zinc-500 font-medium">Update Status:</span>
                <div className="flex flex-wrap gap-1.5">
                  {COLUMNS.map((col) => (
                    <button
                      type="button"
                      key={col.id}
                      onClick={() => handleMove(selectedTicket, col.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border transition ${
                        selectedTicket.column_id === col.id
                          ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black border-zinc-900 dark:border-zinc-100"
                          : "bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600"
                      }`}
                    >
                      {col.title}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
