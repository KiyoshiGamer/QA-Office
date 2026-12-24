import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { env } from "../config/env.js";
import { prepareProjectWorkspace } from "./repoService.js";
import { PLAYWRIGHT_PROJECT_DIR_NAME } from "./playwrightScaffoldService.js";
import type { ProjectRecord } from "../types/index.js";

const execFileAsync = promisify(execFile);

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

function slugifyBranchSegment(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "e2e"
  );
}

function sanitizeGitError(message: string): string {
  return message.replace(/x-access-token:[^@]+@/gi, "x-access-token:***@");
}

function buildAuthenticatedUrl(repoUrl: string): string {
  if (!env.githubToken) return repoUrl;
  try {
    const parsed = new URL(repoUrl);
    if (parsed.hostname.includes("github.com") && !parsed.username) {
      parsed.username = "x-access-token";
      parsed.password = env.githubToken;
      return parsed.toString();
    }
  } catch {
    // Keep SSH or custom URL as-is
  }
  return repoUrl;
}

function buildGitHubBranchUrl(repoUrl: string | null, branch: string): string | null {
  if (!repoUrl) return null;
  const cleaned = repoUrl.trim().replace(/\.git$/i, "");
  const httpsMatch = cleaned.match(/github\.com\/([^/]+)\/([^/]+)/i);
  if (httpsMatch) {
    return `https://github.com/${httpsMatch[1]}/${httpsMatch[2]}/tree/${encodeURIComponent(branch)}`;
  }
  const sshMatch = cleaned.match(/github\.com:([^/]+)\/([^/]+)/i);
  if (sshMatch) {
    return `https://github.com/${sshMatch[1]}/${sshMatch[2]}/tree/${encodeURIComponent(branch)}`;
  }
  return null;
}

export function buildSmartBranchName(params: {
  projectName: string;
  moduleName?: string;
  taskKey?: string;
  explicitBranch?: string;
}): string {
  if (params.explicitBranch?.trim()) {
    return params.explicitBranch.trim().replace(/\s+/g, "-");
  }
  if (params.taskKey?.trim()) {
    const taskPart = slugifyBranchSegment(params.taskKey);
    const featPart = params.moduleName ? `-${slugifyBranchSegment(params.moduleName)}` : "";
    return `qa/task-${taskPart}${featPart}`;
  }
  if (params.moduleName?.trim()) {
    return `qa/feat-${slugifyBranchSegment(params.moduleName)}-e2e`;
  }
  return `qa/e2e-${slugifyBranchSegment(params.projectName)}`;
}

async function runGit(cwd: string, args: string[], timeoutMs = 30000): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    timeout: timeoutMs,
    maxBuffer: 4 * 1024 * 1024,
  });
  return (stdout || "").trim();
}

/**
 * Smart GitHub branch, commit & push for generated qa-automation/ Playwright suites.
 * Creates a clean feature/task QA branch, commits qa-automation/ files, and pushes to origin.
 */
export async function syncAutomationToGitHub(
  project: ProjectRecord,
  options?: {
    moduleName?: string;
    taskKey?: string;
    branchName?: string;
    commitMessage?: string;
  }
): Promise<GitSyncResult> {
  const baseBranch = project.branch || "main";
  const workspaceDir = await prepareProjectWorkspace(project);

  // If project is local_path, qa-automation/ lives in env.workspacesDir/<id>/qa-automation
  // Copy it into the git repo root if workspaceDir != env.workspacesDir/<id>
  const managedSuiteDir = path.join(env.workspacesDir, project.id, PLAYWRIGHT_PROJECT_DIR_NAME);
  const repoSuiteDir = path.join(workspaceDir, PLAYWRIGHT_PROJECT_DIR_NAME);
  if (
    path.resolve(managedSuiteDir) !== path.resolve(repoSuiteDir) &&
    fs.existsSync(managedSuiteDir)
  ) {
    fs.cpSync(managedSuiteDir, repoSuiteDir, { recursive: true, force: true });
  }

  if (!fs.existsSync(path.join(workspaceDir, ".git"))) {
    return {
      synced: false,
      pushed: false,
      branch: null,
      baseBranch,
      commitSha: null,
      branchUrl: null,
      filesChanged: 0,
      message: "Workspace is not a Git repository; files saved locally in qa-automation/.",
    };
  }

  if (!fs.existsSync(repoSuiteDir)) {
    return {
      synced: false,
      pushed: false,
      branch: null,
      baseBranch,
      commitSha: null,
      branchUrl: null,
      filesChanged: 0,
      message: "No qa-automation/ directory found to commit.",
    };
  }

  const branchName = buildSmartBranchName({
    projectName: project.name,
    moduleName: options?.moduleName,
    taskKey: options?.taskKey,
    explicitBranch: options?.branchName,
  });

  try {
    // Configure local git identity for automated QA commits
    await runGit(workspaceDir, ["config", "user.name", "QA-Office Agent"]);
    await runGit(workspaceDir, ["config", "user.email", "qa-office-bot@users.noreply.github.com"]);

    // Ensure origin uses authenticated URL when GITHUB_TOKEN is configured
    if (project.repo_url && env.githubToken) {
      const authUrl = buildAuthenticatedUrl(project.repo_url);
      await runGit(workspaceDir, ["remote", "set-url", "origin", authUrl]).catch(() => {});
    }

    // Create or switch to smart feature/task QA branch
    await runGit(workspaceDir, ["checkout", "-B", branchName]);

    // Stage qa-automation/ files
    await runGit(workspaceDir, ["add", "-A", PLAYWRIGHT_PROJECT_DIR_NAME]);

    const statusOut = await runGit(workspaceDir, [
      "status",
      "--porcelain",
      PLAYWRIGHT_PROJECT_DIR_NAME,
    ]);
    const changedLines = statusOut
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    let commitSha: string | null = null;
    if (changedLines.length > 0) {
      const scope = options?.moduleName
        ? `feat(${slugifyBranchSegment(options.moduleName)})`
        : options?.taskKey
        ? `task(${options.taskKey})`
        : "qa-automation";
      const commitMsg =
        options?.commitMessage ||
        `test(${scope}): sync Playwright qa-automation suite from QA-Office`;
      await runGit(workspaceDir, ["commit", "-m", commitMsg]);
    }

    commitSha = await runGit(workspaceDir, ["rev-parse", "--short", "HEAD"]).catch(() => null);

    // Push branch to origin
    let pushed = false;
    let pushMessage = `Committed ${changedLines.length} file(s) on branch "${branchName}".`;
    try {
      await runGit(workspaceDir, ["push", "-u", "origin", branchName], 45000);
      pushed = true;
      pushMessage =
        changedLines.length > 0
          ? `Committed ${changedLines.length} file(s) and pushed branch "${branchName}" to GitHub.`
          : `Branch "${branchName}" is up to date and pushed to GitHub.`;
    } catch (pushErr) {
      const errText = sanitizeGitError(
        pushErr instanceof Error ? pushErr.message : String(pushErr)
      );
      pushMessage = `Committed on local branch "${branchName}", but push failed: ${errText.slice(0, 180)}`;
    }

    return {
      synced: true,
      pushed,
      branch: branchName,
      baseBranch,
      commitSha,
      branchUrl: buildGitHubBranchUrl(project.repo_url, branchName),
      filesChanged: changedLines.length,
      message: pushMessage,
    };
  } catch (err) {
    const errText = sanitizeGitError(err instanceof Error ? err.message : String(err));
    return {
      synced: false,
      pushed: false,
      branch: branchName,
      baseBranch,
      commitSha: null,
      branchUrl: null,
      filesChanged: 0,
      message: `Git sync failed: ${errText.slice(0, 220)}`,
    };
  }
}
