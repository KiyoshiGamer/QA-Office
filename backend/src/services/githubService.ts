import { pool } from "../db/pool.js";
import { env } from "../config/env.js";
import { getProjectById } from "./projectService.js";
import type { QAReportRecord, StagedGitHubIssue } from "../types/index.js";

export function parseGitHubOwnerRepo(repoUrl: string | null): { owner: string; repo: string } | null {
  if (!repoUrl) return null;
  const trimmed = repoUrl.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  const httpsMatch = trimmed.match(/github\.com\/([^/\s]+)\/([^/\s]+)/i);
  if (httpsMatch) {
    return { owner: httpsMatch[1], repo: httpsMatch[2] };
  }
  const sshMatch = trimmed.match(/github\.com:([^/\s]+)\/([^/\s]+)/i);
  if (sshMatch) {
    return { owner: sshMatch[1], repo: sshMatch[2] };
  }
  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    return { owner: slugMatch[1], repo: slugMatch[2] };
  }
  return null;
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
    "User-Agent": "QA-Office-PERN",
  };
}

export async function findOpenGitHubIssueByFingerprint(
  repoUrlOrSlug: string,
  fingerprint: string,
  overrideToken?: string
): Promise<{ issueNumber: number; issueUrl: string } | null> {
  const token = (overrideToken || env.githubToken || "").trim();
  const parsedRepo = parseGitHubOwnerRepo(repoUrlOrSlug);
  if (!token || !parsedRepo || !fingerprint) return null;

  try {
    const query = encodeURIComponent(
      `repo:${parsedRepo.owner}/${parsedRepo.repo} is:issue is:open "qa-office-fingerprint: ${fingerprint}" in:body`
    );
    const res = await fetch(`https://api.github.com/search/issues?q=${query}&per_page=1`, {
      headers: githubHeaders(token),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      items?: Array<{ number: number; html_url: string }>;
    };
    const match = data.items?.[0];
    return match ? { issueNumber: match.number, issueUrl: match.html_url } : null;
  } catch {
    return null;
  }
}

export async function isGitHubIssueOpen(
  repoUrlOrSlug: string,
  issueNumber: number,
  overrideToken?: string
): Promise<boolean | null> {
  const token = (overrideToken || env.githubToken || "").trim();
  const parsedRepo = parseGitHubOwnerRepo(repoUrlOrSlug);
  if (!token || !parsedRepo) return null;

  try {
    const res = await fetch(
      `https://api.github.com/repos/${parsedRepo.owner}/${parsedRepo.repo}/issues/${issueNumber}`,
      { headers: githubHeaders(token) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { state?: string };
    return data.state === "open";
  } catch {
    return null;
  }
}

export async function createGitHubIssue(params: {
  repoUrlOrSlug: string | null;
  title: string;
  body: string;
  labels: string[];
  overrideToken?: string;
}): Promise<{ issueNumber: number; issueUrl: string }> {
  const token = (params.overrideToken || env.githubToken || "").trim();
  if (!token) {
    throw new Error("GITHUB_TOKEN is not configured in QA Office environment.");
  }
  const parsedRepo = parseGitHubOwnerRepo(params.repoUrlOrSlug);
  if (!parsedRepo) {
    throw new Error(
      "Project does not have a valid GitHub repository configured (expected owner/repo or https://github.com/owner/repo)."
    );
  }

  const ghRes = await fetch(
    `https://api.github.com/repos/${parsedRepo.owner}/${parsedRepo.repo}/issues`,
    {
      method: "POST",
      headers: githubHeaders(token),
      body: JSON.stringify({
        title: params.title.slice(0, 250),
        body: params.body,
        labels: params.labels.length > 0 ? params.labels : ["bug", "playwright", "automated-test"],
      }),
    }
  );

  if (!ghRes.ok) {
    const errText = await ghRes.text();
    throw new Error(`GitHub API error (${ghRes.status}): ${errText.slice(0, 300)}`);
  }

  const created = (await ghRes.json()) as { html_url: string; number: number };
  return { issueNumber: created.number, issueUrl: created.html_url };
}

export async function publishApprovedGitHubIssue(
  projectId: string,
  reportId: string,
  issueId: string,
  overrideToken?: string
): Promise<{ report: QAReportRecord; publishedUrl: string; issueNumber: number }> {
  const token = (overrideToken || env.githubToken || "").trim();
  if (!token) {
    throw new Error(
      "GITHUB_TOKEN is not configured. Set GITHUB_TOKEN in .env or provide a token in the publish request."
    );
  }

  const project = await getProjectById(projectId);
  if (!project) throw new Error("Project not found");

  const parsedRepo = parseGitHubOwnerRepo(project.repo_url);
  if (!parsedRepo) {
    throw new Error(
      "Project does not have a valid GitHub repository URL (expected https://github.com/owner/repo)."
    );
  }

  const { rows } = await pool.query(
    "SELECT * FROM qa_reports WHERE id = $1 AND project_id = $2",
    [reportId, projectId]
  );
  if (!rows[0]) throw new Error("QA report not found");

  const report = rows[0] as QAReportRecord;
  const target = (report.staged_github_issues || []).find((i) => i.id === issueId);
  if (!target) throw new Error("Staged issue not found");
  if (!target.approved) {
    throw new Error("Human approval is required before publishing this issue to GitHub.");
  }
  if (target.publishedUrl && target.issueNumber) {
    return { report, publishedUrl: target.publishedUrl, issueNumber: target.issueNumber };
  }

  const ghRes = await fetch(
    `https://api.github.com/repos/${parsedRepo.owner}/${parsedRepo.repo}/issues`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "QA-Office-PERN",
      },
      body: JSON.stringify({
        title: target.title,
        body: target.body,
        labels: target.labels || ["qa-office"],
      }),
    }
  );

  if (!ghRes.ok) {
    const errText = await ghRes.text();
    throw new Error(`GitHub API error (${ghRes.status}): ${errText.slice(0, 300)}`);
  }

  const created = (await ghRes.json()) as { html_url: string; number: number };

  const updatedIssues: StagedGitHubIssue[] = report.staged_github_issues.map((issue) =>
    issue.id === issueId
      ? { ...issue, publishedUrl: created.html_url, issueNumber: created.number }
      : issue
  );

  const { rows: updatedRows } = await pool.query(
    "UPDATE qa_reports SET staged_github_issues = $2::jsonb WHERE id = $1 RETURNING *",
    [reportId, JSON.stringify(updatedIssues)]
  );

  return {
    report: updatedRows[0] as QAReportRecord,
    publishedUrl: created.html_url,
    issueNumber: created.number,
  };
}
