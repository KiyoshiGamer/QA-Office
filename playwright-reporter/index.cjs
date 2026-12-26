"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const DEFAULT_API_URL = "http://127.0.0.1:8008";
const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_MAX_ARTIFACT_BYTES = 4 * 1024 * 1024; // 4 MB

function parseEnvFile(filePath) {
  const vars = {};
  try {
    if (!fs.existsSync(filePath)) return vars;
    const raw = fs.readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key) vars[key] = val;
    }
  } catch {
    // Ignore unreadable .env files
  }
  return vars;
}

function loadEnvFallback(candidateDirs, explicitEnvFile) {
  const collected = {};
  const files = [];
  if (explicitEnvFile) {
    files.push(path.resolve(explicitEnvFile));
  }
  const seenDirs = new Set();
  for (const dir of candidateDirs) {
    if (!dir) continue;
    let current = path.resolve(dir);
    // Walk up up to 4 parent levels so monorepos / qa-automation subfolders find root .env
    for (let depth = 0; depth < 5; depth++) {
      if (!seenDirs.has(current)) {
        seenDirs.add(current);
        files.push(path.join(current, ".env.local"));
        files.push(path.join(current, ".env"));
      }
      const parent = path.dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }

  for (const file of files) {
    const parsed = parseEnvFile(file);
    for (const [k, v] of Object.entries(parsed)) {
      if (collected[k] === undefined) {
        collected[k] = v;
      }
    }
  }
  return collected;
}

function resolveIngestUrl(rawUrl) {
  const base = (rawUrl || DEFAULT_API_URL).trim().replace(/\/+$/, "");
  if (/\/api\/integrations\/playwright\/runs$/i.test(base)) {
    return base;
  }
  if (/\/api$/i.test(base)) {
    return `${base}/integrations/playwright/runs`;
  }
  return `${base}/api/integrations/playwright/runs`;
}

function detectSource() {
  if (process.env.QA_OFFICE_RUN_SOURCE) {
    const forced = process.env.QA_OFFICE_RUN_SOURCE.trim().toLowerCase();
    if (["vscode", "cli", "ci", "unknown"].includes(forced)) return forced;
  }
  const argvJoined = process.argv.join(" ").toLowerCase();
  if (
    argvJoined.includes("test-server") ||
    process.env.VSCODE_PID ||
    process.env.VSCODE_IPC_HOOK_CLI ||
    process.env.ELECTRON_RUN_AS_NODE === "1"
  ) {
    return "vscode";
  }
  if (process.env.CI) {
    return "ci";
  }
  return "cli";
}

function readGitMetadata(cwd) {
  const runGit = (args) => {
    try {
      return execFileSync("git", args, {
        cwd,
        encoding: "utf8",
        timeout: 1500,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    } catch {
      return undefined;
    }
  };
  return {
    branch: runGit(["rev-parse", "--abbrev-ref", "HEAD"]),
    commitSha: runGit(["rev-parse", "--short", "HEAD"]),
  };
}

function normalizeStatus(pwStatus) {
  switch (pwStatus) {
    case "passed":
      return "passed";
    case "skipped":
      return "skipped";
    case "timedOut":
      return "timedOut";
    case "interrupted":
      return "interrupted";
    default:
      return "failed";
  }
}

function normalizeRunStatus(pwStatus) {
  switch (pwStatus) {
    case "passed":
      return "PASSED";
    case "timedout":
      return "TIMED_OUT";
    case "interrupted":
      return "INTERRUPTED";
    default:
      return "FAILED";
  }
}

class QAOfficePlaywrightReporter {
  constructor(options = {}) {
    this._options = options || {};
    this._resetState();
  }

  _resetState() {
    this._runKey = crypto.randomUUID();
    this._rootDir = process.cwd();
    this._config = null;
    this._startedAt = new Date().toISOString();
    this._startMs = Date.now();
    this._results = new Map();
    this._envFallback = {};
  }

  // Keep Playwright's default terminal reporter active and avoid breaking VS Code Test Explorer streams
  printsToStdio() {
    return false;
  }

  onBegin(config) {
    try {
      this._resetState();
      this._config = config || null;
      this._rootDir = (config && config.rootDir) || process.cwd();
      const configDir = config && config.configFile ? path.dirname(config.configFile) : null;
      // Auto-load .env so VS Code Test Explorer (which does not source shell profiles) finds QA Office settings
      this._envFallback = loadEnvFallback(
        [configDir, this._rootDir, process.cwd()],
        this._options.envFile
      );
    } catch {
      // Never throw inside reporter hooks
    }
  }

  onTestEnd(test, result) {
    try {
      const project = typeof test.parent?.project === "function" ? test.parent.project() : null;
      const projectName = (project && project.name) || "";
      const browser =
        (project && project.use && (project.use.browserName || project.use.defaultBrowserType)) ||
        projectName ||
        "chromium";

      const rawFile = (test.location && test.location.file) || "unknown.spec.ts";
      const relFile = path.isAbsolute(rawFile)
        ? path.relative(this._rootDir, rawFile).replace(/\\/g, "/")
        : rawFile.replace(/\\/g, "/");

      const titlePath =
        typeof test.titlePath === "function"
          ? test.titlePath().filter((segment) => segment && segment !== projectName)
          : [test.title];
      const fullTitle = titlePath.join(" > ") || test.title || "Unnamed test";

      const errors = Array.isArray(result.errors) && result.errors.length > 0
        ? result.errors
        : result.error
        ? [result.error]
        : [];
      const errorMessage =
        errors
          .map((e) => (e && (e.message || e.value)) || "")
          .filter(Boolean)
          .join("\n\n") || null;
      const errorStack =
        errors
          .map((e) => (e && e.stack) || "")
          .filter(Boolean)
          .join("\n\n") || null;

      const status = normalizeStatus(result.status);
      const isFailure = status === "failed" || status === "timedOut" || status === "interrupted";
      const uploadArtifacts = this._options.uploadArtifacts !== false;
      const maxBytes =
        typeof this._options.maxArtifactBytes === "number"
          ? this._options.maxArtifactBytes
          : DEFAULT_MAX_ARTIFACT_BYTES;

      const attachments = [];
      for (const att of result.attachments || []) {
        if (!att || !att.name) continue;
        const item = {
          name: String(att.name),
          contentType: att.contentType || "application/octet-stream",
          path: att.path
            ? path.isAbsolute(att.path)
              ? path.relative(this._rootDir, att.path).replace(/\\/g, "/")
              : String(att.path)
            : undefined,
        };

        // Upload screenshots and traces for failing/timed-out tests within size cap
        if (isFailure && uploadArtifacts) {
          const isRelevant =
            (item.contentType || "").startsWith("image/") ||
            item.contentType === "application/zip" ||
            /screenshot|trace/i.test(item.name) ||
            /\.(png|jpe?g|webp|zip)$/i.test(att.path || "");

          if (isRelevant) {
            try {
              if (att.body && Buffer.isBuffer(att.body) && att.body.length <= maxBytes) {
                item.contentBase64 = att.body.toString("base64");
              } else if (att.path && fs.existsSync(att.path)) {
                const stat = fs.statSync(att.path);
                if (stat.size > 0 && stat.size <= maxBytes) {
                  item.contentBase64 = fs.readFileSync(att.path).toString("base64");
                }
              }
            } catch {
              // Keep attachment path reference even if file read fails
            }
          }
        }
        attachments.push(item);
      }

      const key = test.id || `${relFile}::${fullTitle}::${projectName}`;
      this._results.set(key, {
        title: test.title || "Unnamed test",
        fullTitle,
        filePath: relFile,
        line: test.location && typeof test.location.line === "number" ? test.location.line : null,
        browser,
        projectName,
        status,
        durationMs: typeof result.duration === "number" ? Math.max(0, Math.round(result.duration)) : 0,
        retry: typeof result.retry === "number" ? result.retry : 0,
        errorMessage,
        errorStack,
        attachments,
      });
    } catch {
      // Never disrupt Playwright test execution
    }
  }

  _getSetting(optionKey, envKey, defaultValue = "") {
    if (this._options[optionKey] !== undefined && this._options[optionKey] !== "") {
      return this._options[optionKey];
    }
    if (process.env[envKey] !== undefined && process.env[envKey] !== "") {
      return process.env[envKey];
    }
    if (this._envFallback[envKey] !== undefined && this._envFallback[envKey] !== "") {
      return this._envFallback[envKey];
    }
    return defaultValue;
  }

  _log(message) {
    if (this._options.silent) return;
    try {
      process.stderr.write(`[QA Office Reporter] ${message}\n`);
    } catch {
      // ignore stdio errors
    }
  }

  async onEnd(result) {
    try {
      if (this._options.enabled === false) return;
      const enabledEnv = String(this._getSetting("enabled", "QA_OFFICE_REPORTER_ENABLED", "true"))
        .trim()
        .toLowerCase();
      if (enabledEnv === "false" || enabledEnv === "0") return;

      const tests = Array.from(this._results.values());
      if (tests.length === 0) return;

      const token = String(this._getSetting("token", "QA_OFFICE_TOKEN", "")).trim();
      if (!token) {
        this._log("Skipped reporting: QA_OFFICE_TOKEN is not configured.");
        return;
      }

      const rawApiUrl = String(
        this._options.apiUrl ||
          this._options.endpoint ||
          this._getSetting("apiUrl", "QA_OFFICE_API_URL", DEFAULT_API_URL)
      );
      const endpointUrl = resolveIngestUrl(rawApiUrl);
      const timeoutMs =
        typeof this._options.timeoutMs === "number" && this._options.timeoutMs > 0
          ? this._options.timeoutMs
          : DEFAULT_TIMEOUT_MS;

      const configProjects = Array.isArray(this._config && this._config.projects)
        ? this._config.projects.map((p) => p.name).filter(Boolean)
        : [];
      const firstBaseUrl =
        (this._config &&
          Array.isArray(this._config.projects) &&
          this._config.projects.find((p) => p.use && p.use.baseURL)?.use?.baseURL) ||
        undefined;

      const git = readGitMetadata(this._rootDir);
      const finishedAt = new Date().toISOString();
      const durationMs =
        result && typeof result.duration === "number"
          ? Math.max(0, Math.round(result.duration))
          : Math.max(0, Date.now() - this._startMs);

      const payload = {
        runKey: this._runKey,
        source: detectSource(),
        status: normalizeRunStatus(result && result.status),
        startedAt: this._startedAt,
        finishedAt,
        durationMs,
        environment: {
          os: `${os.platform()} ${os.release()} (${os.arch()})`,
          nodeVersion: process.version,
          playwrightVersion: (this._config && this._config.version) || undefined,
          branch: git.branch,
          commitSha: git.commitSha,
          ci: Boolean(process.env.CI),
          projects: configProjects,
          baseUrl: firstBaseUrl,
        },
        tests,
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(endpointUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!res.ok) {
          let errDetail = `HTTP ${res.status}`;
          try {
            const body = await res.json();
            if (body && body.error) errDetail = `${errDetail}: ${body.error}`;
          } catch {
            // ignore non-json error body
          }
          this._log(
            `Could not submit results (${errDetail}). Playwright results and exit code are unaffected.`
          );
          return;
        }

        const data = await res.json().catch(() => ({}));
        const s = data.summary || {};
        const issueNote =
          data.issuesCreated > 0
            ? `, ${data.issuesCreated} GitHub issue(s) created`
            : data.issuesPendingApproval > 0
            ? `, ${data.issuesPendingApproval} GitHub issue(s) awaiting approval`
            : "";
        this._log(
          `Reported ${s.total ?? tests.length} test(s) (${s.passed ?? 0} passed, ${
            s.failed ?? 0
          } failed, ${s.skipped ?? 0} skipped${issueNote}) to QA Office.`
        );
      } catch (err) {
        const reason = err && err.name === "AbortError" ? `timed out after ${timeoutMs}ms` : err?.message || "network error";
        this._log(
          `QA Office unavailable (${reason}). Playwright results and exit code are unaffected.`
        );
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Final safety net: never affect Playwright exit code
    }
  }
}

module.exports = QAOfficePlaywrightReporter;
module.exports.default = QAOfficePlaywrightReporter;
module.exports.QAOfficePlaywrightReporter = QAOfficePlaywrightReporter;
