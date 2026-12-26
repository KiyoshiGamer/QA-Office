"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Kanban,
  ListChecks,
  Bot,
  PlayCircle,
  Radio,
  FileText,
  Settings,
  GitBranch,
  FolderOpen,
  Code2,
  ExternalLink,
} from "lucide-react";
import type { DynamicAgent, ProjectBundle } from "../lib/api";

interface ProjectNavProps {
  projectId: string;
  bundle: ProjectBundle | null;
  agents: DynamicAgent[];
}

export default function ProjectNav({ projectId, bundle, agents }: ProjectNavProps) {
  const pathname = usePathname();
  const basePath = `/projects/${projectId}`;

  const project = bundle?.project;
  const activeAgentsCount = agents.filter((a) => a.is_active).length;

  const tabs = [
    {
      label: "Overview",
      href: basePath,
      icon: BookOpen,
      active: pathname === basePath,
      count: null as number | null,
    },
    {
      label: "Kanban Board",
      href: `${basePath}/kanban`,
      icon: Kanban,
      active: pathname.startsWith(`${basePath}/kanban`),
      count: bundle?.tickets.length ?? null,
    },
    {
      label: "Test Cases",
      href: `${basePath}/test-cases`,
      icon: ListChecks,
      active: pathname.startsWith(`${basePath}/test-cases`),
      count: bundle?.testCases.length ?? null,
    },
    {
      label: "Agents",
      href: `${basePath}/agents`,
      icon: Bot,
      active: pathname.startsWith(`${basePath}/agents`),
      count: activeAgentsCount || null,
    },
    {
      label: "Test Runs & Reports",
      href: `${basePath}/runs`,
      icon: PlayCircle,
      active: pathname.startsWith(`${basePath}/runs`),
      count: bundle?.testRuns?.length ?? (bundle?.latestRun ? 1 : null),
    },
    {
      label: "External Test Runs",
      href: `${basePath}/external-runs`,
      icon: Radio,
      active: pathname.startsWith(`${basePath}/external-runs`),
      count: null as number | null,
    },
    {
      label: "Requirements",
      href: `${basePath}/requirements`,
      icon: FileText,
      active: pathname.startsWith(`${basePath}/requirements`),
      count: bundle?.requirements.length ?? null,
    },
    {
      label: "Settings",
      href: `${basePath}/settings`,
      icon: Settings,
      active: pathname.startsWith(`${basePath}/settings`),
      count: null as number | null,
    },
  ];

  return (
    <div className="border-b border-zinc-200 dark:border-zinc-800/90 bg-zinc-50/80 dark:bg-[#0a0a0a]">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6">
        {/* Compact Repo Context Row (GitHub style) */}
        {project && (
          <div className="pt-3 pb-1 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm tracking-tight">
                {project.name}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400">
                {project.source_type === "github" ? (
                  <>
                    <GitBranch className="w-3 h-3" />
                    <span>{project.branch || "main"}</span>
                  </>
                ) : project.source_type === "local_path" ? (
                  <>
                    <FolderOpen className="w-3 h-3" />
                    <span>local</span>
                  </>
                ) : (
                  <>
                    <Code2 className="w-3 h-3" />
                    <span>inline</span>
                  </>
                )}
              </span>
              {project.repo_url && (
                <a
                  href={project.repo_url}
                  target="_blank"
                  rel="noreferrer"
                  className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 truncate max-w-xs transition"
                >
                  <span className="truncate">
                    {project.repo_url.replace(/^https?:\/\/(www\.)?github\.com\//, "")}
                  </span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              )}
            </div>

            <div className="hidden md:flex items-center gap-2 text-[11px] text-zinc-500 font-mono">
              <span>{project.target_base_url}</span>
            </div>
          </div>
        )}

        {/* GitHub Repository-Style Horizontal Tab Bar */}
        <nav
          aria-label="Project navigation"
          className="flex items-center gap-1 overflow-x-auto -mb-px pt-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`relative inline-flex items-center gap-2 px-3 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
                  tab.active
                    ? "border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-zinc-100"
                    : "border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:border-zinc-300 dark:hover:border-zinc-700"
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    tab.active
                      ? "text-zinc-900 dark:text-zinc-100"
                      : "text-zinc-400 dark:text-zinc-500"
                  }`}
                />
                <span>{tab.label}</span>
                {tab.count !== null && tab.count > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                      tab.active
                        ? "bg-zinc-200/80 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                        : "bg-zinc-200/60 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
