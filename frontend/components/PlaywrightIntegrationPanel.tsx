"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Radio,
  RefreshCw,
  Save,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { qaApi, type PlaywrightIntegrationConfig } from "../lib/api";

interface PlaywrightIntegrationPanelProps {
  projectId: string;
}

export default function PlaywrightIntegrationPanel({
  projectId,
}: PlaywrightIntegrationPanelProps) {
  const [config, setConfig] = useState<PlaywrightIntegrationConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Ephemeral freshly generated token — shown once, never persisted in browser storage or logs
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Form state
  const [enabled, setEnabled] = useState(false);
  const [githubRepo, setGithubRepo] = useState("");
  const [githubTokenInput, setGithubTokenInput] = useState("");
  const [autoCreateIssues, setAutoCreateIssues] = useState(false);
  const [requireManualApproval, setRequireManualApproval] = useState(true);

  useEffect(() => {
    let active = true;
    qaApi
      .getPlaywrightIntegration(projectId)
      .then(({ integration }) => {
        if (!active) return;
        setConfig(integration);
        setEnabled(integration.enabled);
        setGithubRepo(integration.github_repo || "");
        setAutoCreateIssues(integration.auto_create_issues);
        setRequireManualApproval(integration.require_manual_approval);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload: {
        enabled: boolean;
        github_repo: string | null;
        github_token?: string | null;
        auto_create_issues: boolean;
        require_manual_approval: boolean;
      } = {
        enabled,
        github_repo: githubRepo.trim() || null,
        auto_create_issues: autoCreateIssues,
        require_manual_approval: requireManualApproval,
      };
      if (githubTokenInput.trim()) {
        payload.github_token = githubTokenInput.trim();
      }
      const { integration } = await qaApi.updatePlaywrightIntegration(projectId, payload);
      setConfig(integration);
      setGithubTokenInput("");
      setNotice("Playwright integration settings saved.");
      setTimeout(() => setNotice(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRotateToken = async () => {
    if (
      config?.has_token &&
      !window.confirm(
        "Regenerate the integration token? External projects using the previous token will stop reporting until updated."
      )
    ) {
      return;
    }
    setRotating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await qaApi.rotatePlaywrightToken(projectId);
      setConfig(res.integration);
      setEnabled(res.integration.enabled);
      setFreshToken(res.token);
      setNotice("New project integration token generated. Copy it now — it will not be shown again.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRotating(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 flex items-center gap-2 text-xs text-zinc-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading Playwright integration settings...</span>
      </div>
    );
  }

  const apiBase = config?.endpoint_url
    ? config.endpoint_url.replace(/\/api\/integrations\/playwright\/runs$/, "")
    : "http://127.0.0.1:8008";

  const envSnippet = `QA_OFFICE_API_URL=${apiBase}\nQA_OFFICE_TOKEN=<paste-generated-project-token>`;

  const configSnippet = `import { defineConfig } from '@playwright/test';

export default defineConfig({
  reporter: [
    ['html', { open: 'never' }],
    ['qa-office-playwright-reporter'],
  ],
  use: {
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});`;

  const pingSnippet = `curl -H "Authorization: Bearer $QA_OFFICE_TOKEN" ${apiBase}/api/integrations/playwright/ping`;

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4"
      >
        <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-emerald-500" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                External Playwright Test Integration
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Receive test results automatically from external Playwright runs (VS Code Test Explorer &amp; terminal CLI) and create GitHub Issues for genuine bugs.
              </p>
            </div>
          </div>
          {config?.last_received_at && (
            <span className="text-[11px] font-mono text-zinc-500">
              Last report: {new Date(config.last_received_at).toLocaleString()}
            </span>
          )}
        </div>

        {notice && (
          <div className="px-3.5 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="px-3.5 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Enable Playwright Integration */}
        <label className="flex items-center justify-between p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 cursor-pointer text-xs">
          <div>
            <div className="font-medium text-zinc-900 dark:text-zinc-100">
              Enable Playwright Integration
            </div>
            <div className="text-[11px] text-zinc-500">
              Allow external Playwright test runs authenticated with this project&apos;s token to submit results.
            </div>
          </div>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="w-4 h-4 accent-zinc-900 dark:accent-zinc-100"
          />
        </label>

        {/* Project Integration Token */}
        <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-zinc-500" />
                <span>Project Integration Token</span>
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                {config?.has_token ? (
                  <>
                    Active token:{" "}
                    <code className="font-mono text-zinc-700 dark:text-zinc-300">
                      {config.token_prefix}
                    </code>
                    {config.token_rotated_at && (
                      <> · rotated {new Date(config.token_rotated_at).toLocaleDateString()}</>
                    )}
                  </>
                ) : (
                  "No integration token generated yet."
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={rotating}
              onClick={handleRotateToken}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 transition"
            >
              {rotating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{config?.has_token ? "Regenerate Token" : "Generate Token"}</span>
            </button>
          </div>

          {freshToken && (
            <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 space-y-2">
              <div className="text-[11px] font-medium text-amber-800 dark:text-amber-200">
                Save this token to your external project&apos;s <code>.env</code> file now. For security, it cannot be viewed again after leaving this page.
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-2.5 py-1.5 rounded bg-zinc-950 text-emerald-400 text-[11px] font-mono break-all select-all">
                  {freshToken}
                </code>
                <button
                  type="button"
                  onClick={() => copyText("fresh-token", freshToken)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black text-[11px] font-medium shrink-0"
                >
                  {copiedKey === "fresh-token" ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedKey === "fresh-token" ? "Copied" : "Copy"}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* GitHub Repository & Issue Automation */}
        <div className="space-y-3 pt-1">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              GitHub Repository for Automated Bug Issues
            </label>
            <input
              type="text"
              value={githubRepo}
              onChange={(e) => setGithubRepo(e.target.value)}
              placeholder={
                config?.effective_github_repo || "owner/repo or https://github.com/owner/repo"
              }
              className="w-full max-w-lg px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
            />
            <p className="text-[11px] text-zinc-500 mt-1">
              Leave blank to use the project&apos;s connected GitHub repository
              {config?.effective_github_repo ? ` (${config.effective_github_repo})` : ""}.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 max-w-lg mb-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                GitHub Personal Access Token (for creating Issues)
              </label>
              {config?.github_token_configured ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Connected</span>
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  Not configured
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 max-w-lg">
              <input
                type="password"
                value={githubTokenInput}
                onChange={(e) => setGithubTokenInput(e.target.value)}
                placeholder={
                  config?.github_token_configured
                    ? "•••••••••••••••••••• (leave blank to keep current token)"
                    : "ghp_... or github_pat_..."
                }
                className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
              />
              {config?.has_project_github_token && (
                <button
                  type="button"
                  onClick={async () => {
                    const { integration } = await qaApi.updatePlaywrightIntegration(projectId, {
                      github_token: null,
                    });
                    setConfig(integration);
                    setNotice("Saved project GitHub token cleared.");
                    setTimeout(() => setNotice(null), 3000);
                  }}
                  className="px-2.5 py-2 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                >
                  Clear
                </button>
              )}
            </div>
            <p className="text-[11px] text-zinc-500 mt-1">
              Stored securely on the QA Office backend (never shown again). Requires{" "}
              <code>Issues: Read and write</code> permission on the target repo, or set{" "}
              <code>GITHUB_TOKEN</code> in QA Office <code>.env</code>.
            </p>
          </div>

          <label className="flex items-center justify-between p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 cursor-pointer text-xs">
            <div>
              <div className="font-medium text-zinc-900 dark:text-zinc-100">
                Automatic GitHub Issue Creation
              </div>
              <div className="text-[11px] text-zinc-500">
                Automatically process genuine application bugs for GitHub Issue creation (skips test script, environment, and infrastructure errors).
              </div>
            </div>
            <input
              type="checkbox"
              checked={autoCreateIssues}
              onChange={(e) => setAutoCreateIssues(e.target.checked)}
              className="w-4 h-4 accent-zinc-900 dark:accent-zinc-100"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 cursor-pointer text-xs">
            <div>
              <div className="font-medium text-zinc-900 dark:text-zinc-100">
                Require Manual Approval Before Creating Issues
              </div>
              <div className="text-[11px] text-zinc-500">
                Stage identified application bugs in External Test Runs for one-click review and approval before posting to GitHub.
              </div>
            </div>
            <input
              type="checkbox"
              checked={requireManualApproval}
              onChange={(e) => setRequireManualApproval(e.target.checked)}
              className="w-4 h-4 accent-zinc-900 dark:accent-zinc-100"
            />
          </label>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Playwright Settings</span>
          </button>
        </div>
      </form>

      {/* Integration Setup Instructions */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0a0a0a] p-5 space-y-4 text-xs">
        <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3 flex items-center gap-2">
          <Terminal className="w-4 h-4 text-zinc-400" />
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              External Project Setup Instructions
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Works with both <strong>Playwright VS Code Test Explorer</strong> and terminal commands (<code>npx playwright test</code>).
            </p>
          </div>
        </div>

        <ol className="space-y-4 list-decimal list-inside text-zinc-700 dark:text-zinc-300">
          <li className="space-y-1.5">
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              Install or reference the QA Office Playwright reporter
            </span>
            <pre className="p-2.5 rounded-lg bg-zinc-950 text-zinc-200 font-mono text-[11px] overflow-x-auto">
              npm install -D &quot;file:/path/to/qa-office/playwright-reporter&quot;
            </pre>
          </li>

          <li className="space-y-1.5">
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              Add the QA Office API endpoint &amp; integration token to your external project&apos;s{" "}
              <code>.env</code>
            </span>
            <p className="text-[11px] text-zinc-500">
              Keep <code>.env</code> out of git and never place tokens in frontend code. The reporter automatically reads <code>.env</code> during VS Code Test Explorer and CLI runs.
            </p>
            <div className="relative">
              <pre className="p-2.5 rounded-lg bg-zinc-950 text-zinc-200 font-mono text-[11px] overflow-x-auto">
                {envSnippet}
              </pre>
              <button
                type="button"
                onClick={() => copyText("env", envSnippet)}
                className="absolute top-2 right-2 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] inline-flex items-center gap-1"
              >
                {copiedKey === "env" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === "env" ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </li>

          <li className="space-y-1.5">
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              Add the reporter in <code>playwright.config.ts</code> alongside your existing reporters
            </span>
            <div className="relative">
              <pre className="p-2.5 rounded-lg bg-zinc-950 text-zinc-200 font-mono text-[11px] overflow-x-auto">
                {configSnippet}
              </pre>
              <button
                type="button"
                onClick={() => copyText("pwconfig", configSnippet)}
                className="absolute top-2 right-2 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] inline-flex items-center gap-1"
              >
                {copiedKey === "pwconfig" ? (
                  <Check className="w-3 h-3" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedKey === "pwconfig" ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </li>

          <li className="space-y-1.5">
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              Verify connectivity and run tests
            </span>
            <div className="relative">
              <pre className="p-2.5 rounded-lg bg-zinc-950 text-zinc-200 font-mono text-[11px] overflow-x-auto">
                {pingSnippet}
              </pre>
              <button
                type="button"
                onClick={() => copyText("ping", pingSnippet)}
                className="absolute top-2 right-2 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] inline-flex items-center gap-1"
              >
                {copiedKey === "ping" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === "ping" ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <p className="text-[11px] text-zinc-500">
              Run <code>npx playwright test</code> or trigger a test from VS Code Test Explorer, then open the <strong>External Test Runs</strong> tab.
            </p>
          </li>
        </ol>
      </div>
    </div>
  );
}
