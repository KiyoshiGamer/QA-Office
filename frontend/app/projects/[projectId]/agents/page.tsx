"use client";

import React from "react";
import { useProjectWorkspace } from "../../../../components/ProjectWorkspaceContext";
import AgentStudio from "../../../../components/AgentStudio";

export default function ProjectAgentsPage() {
  const { agents, refreshAgents } = useProjectWorkspace();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Agents
        </h1>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
          Configure AI models, thinking effort, system prompts, responsibilities, and enable or disable individual agents.
        </p>
      </div>

      <AgentStudio agents={agents} onAgentsChanged={refreshAgents} />
    </div>
  );
}
