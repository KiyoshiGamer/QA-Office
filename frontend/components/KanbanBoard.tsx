"use client";

import React, { useState } from "react";
import {
  Activity,
  CheckCircle2,
  Code2,
  FileSearch,
  FileText,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
  AlertTriangle,
} from "lucide-react";
import type { KanbanColumnId, KanbanTicketRecord } from "../lib/api";

const COLUMNS: {
  id: KanbanColumnId;
  title: string;
  subtitle: string;
  badgeColor: string;
}[] = [
  {
    id: "codebase",
    title: "Codebase",
    subtitle: "Repo Scan & Risks",
    badgeColor: "bg-indigo-100 text-indigo-700 border-indigo-200",
  },
  {
    id: "planning",
    title: "Planning",
    subtitle: "Test Cases & Coverage",
    badgeColor: "bg-blue-100 text-blue-700 border-blue-200",
  },
  {
    id: "automation",
    title: "Automation",
    subtitle: "Playwright E2E Scripts",
    badgeColor: "bg-amber-100 text-amber-700 border-amber-200",
  },
  {
    id: "execution",
    title: "Execution",
    subtitle: "Runs & Failure Triage",
    badgeColor: "bg-purple-100 text-purple-700 border-purple-200",
  },
  {
    id: "review",
    title: "Review & Report",
    subtitle: "QA Sign-Off & Issues",
    badgeColor: "bg-emerald-100 text-emerald-700 border-emerald-200",
  },
];

interface KanbanBoardProps {
  tickets: KanbanTicketRecord[];
  onMoveTicket: (ticketId: string, columnId: KanbanColumnId) => Promise<void>;
  onSyncBoard?: () => Promise<void>;
  syncing?: boolean;
}

export default function KanbanBoard({
  tickets,
  onMoveTicket,
  onSyncBoard,
  syncing,
}: KanbanBoardProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTicket, setSelectedTicket] = useState<KanbanTicketRecord | null>(null);

  const filteredTickets = tickets.filter(
    (t) =>
      t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.ticket_key.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.assigned_agent_name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleMove = async (ticket: KanbanTicketRecord, targetCol: KanbanColumnId) => {
    await onMoveTicket(ticket.id, targetCol);
    setSelectedTicket({ ...ticket, column_id: targetCol });
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 shadow-xs">
        <div className="flex items-center space-x-2 text-xs text-slate-600 dark:text-slate-400">
          <span className="font-bold text-slate-900 dark:text-slate-100">QA Orchestration Kanban</span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span>{tickets.length} tasks persisted in PostgreSQL</span>
        </div>

        <div className="flex items-center space-x-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter key, title, or agent..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-blue-500 w-52 sm:w-64"
            />
          </div>

          {onSyncBoard && (
            <button
              onClick={onSyncBoard}
              disabled={syncing}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span>{syncing ? "Syncing..." : "Populate / Sync Board"}</span>
            </button>
          )}
        </div>
      </div>

      {/* 5-Column Board */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-start">
        {COLUMNS.map((col) => {
          const colTickets = filteredTickets.filter((t) => t.column_id === col.id);
          return (
            <div
              key={col.id}
              className="bg-slate-100/80 dark:bg-slate-900/70 rounded-2xl p-3.5 border border-slate-200 dark:border-slate-800 flex flex-col min-h-[460px]"
            >
              <div className="mb-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{col.title}</h3>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {colTickets.length}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{col.subtitle}</p>
              </div>

              <div className="flex-1 space-y-2.5">
                {colTickets.map((ticket) => {
                  const execStatus = ticket.metadata?.executionStatus as string | undefined;
                  return (
                    <div
                      key={ticket.id}
                      onClick={() => setSelectedTicket(ticket)}
                      className="group bg-white dark:bg-slate-800 rounded-xl p-3.5 border border-slate-300 dark:border-slate-700 hover:border-blue-600 shadow-xs hover:shadow-md cursor-pointer transition-all"
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center space-x-1.5">
                          {ticket.ticket_type === "scan" && (
                            <FileSearch className="w-3.5 h-3.5 text-indigo-600" />
                          )}
                          {ticket.ticket_type === "test_case" && (
                            <FileText className="w-3.5 h-3.5 text-blue-600" />
                          )}
                          {ticket.ticket_type === "script" && (
                            <Code2 className="w-3.5 h-3.5 text-amber-600" />
                          )}
                          {ticket.ticket_type === "run" && (
                            <Activity className="w-3.5 h-3.5 text-purple-600" />
                          )}
                          {ticket.ticket_type === "report" && (
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          )}
                          <span className="text-[11px] font-mono font-bold text-slate-700">
                            {ticket.ticket_key}
                          </span>
                        </div>

                        <span
                          className={`text-[10px] uppercase font-bold px-1.5 py-0.5 rounded ${
                            ticket.priority === "Critical"
                              ? "bg-rose-100 text-rose-700"
                              : ticket.priority === "High"
                              ? "bg-red-50 text-red-700"
                              : ticket.priority === "Medium"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {ticket.priority}
                        </span>
                      </div>

                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 leading-snug line-clamp-2">
                        {ticket.title}
                      </h4>

                      {typeof ticket.metadata?.gitBranch === "string" && (
                        <div className="mt-1.5 flex items-center space-x-1 text-[10px] font-mono text-blue-700 dark:text-blue-300 truncate">
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 truncate">
                            branch: {ticket.metadata.gitBranch}
                          </span>
                        </div>
                      )}

                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
                        <span
                          className={`px-1.5 py-0.5 rounded border font-medium truncate max-w-[140px] ${col.badgeColor}`}
                          title={ticket.assigned_agent_name}
                        >
                          {ticket.assigned_agent_name}
                        </span>

                        {execStatus === "passed" && (
                          <span className="flex items-center space-x-0.5 text-emerald-600 font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Pass</span>
                          </span>
                        )}
                        {execStatus === "failed" && (
                          <span className="flex items-center space-x-0.5 text-rose-600 font-semibold">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Fail</span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {colTickets.length === 0 && (
                  <div className="h-28 border-2 border-dashed border-slate-300 rounded-xl flex items-center justify-center text-[11px] text-slate-400 text-center px-3">
                    No tasks in {col.title}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Ticket Inspection Modal */}
      {selectedTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2">
                <span className="px-2 py-0.5 rounded font-mono text-xs font-bold bg-slate-200 text-slate-800">
                  {selectedTicket.ticket_key}
                </span>
                <span className="text-xs font-semibold text-blue-600 uppercase">
                  {selectedTicket.column_id}
                </span>
              </div>
              <button
                onClick={() => setSelectedTicket(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{selectedTicket.title}</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  {selectedTicket.description}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                <div>
                  <span className="text-slate-500 block">Assigned Dynamic Agent</span>
                  <span className="font-semibold text-slate-900">
                    {selectedTicket.assigned_agent_name}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Priority</span>
                  <span className="font-semibold text-slate-900">{selectedTicket.priority}</span>
                </div>
              </div>

              {typeof selectedTicket.metadata?.codeSnippet === "string" && (
                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-1.5">
                    Generated Playwright Script
                  </div>
                  <pre className="p-4 bg-slate-900 text-slate-100 rounded-xl text-[11px] font-mono overflow-x-auto leading-relaxed">
                    {selectedTicket.metadata.codeSnippet}
                  </pre>
                </div>
              )}

              {Array.isArray(selectedTicket.metadata?.steps) && (
                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-1.5">Test Steps</div>
                  <ol className="list-decimal list-inside space-y-1 text-xs text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    {(selectedTicket.metadata.steps as string[]).map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 font-medium">Move Ticket Stage:</span>
                <div className="flex flex-wrap gap-1.5">
                  {COLUMNS.map((col) => (
                    <button
                      key={col.id}
                      onClick={() => handleMove(selectedTicket, col.id)}
                      className={`px-2.5 py-1 rounded text-xs font-medium border transition ${
                        selectedTicket.column_id === col.id
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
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
