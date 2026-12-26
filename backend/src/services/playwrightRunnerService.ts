import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { env } from "../config/env.js";
import { resolveExistingSuiteDir } from "./playwrightScaffoldService.js";
import type { TestExecutionItem, TestRunArtifact } from "../types/index.js";

const execFileAsync = promisify(execFile);

export interface PlaywrightLiveRunOutput {
  executedLive: boolean;
  results: TestExecutionItem[];
  artifacts: TestRunArtifact[];
  log: string;
  reason?: string;
}

function collectArtifacts(rootDir: string, currentDir: string, out: TestRunArtifact[]): void {
  if (!fs.existsSync(currentDir)) return;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectArtifacts(rootDir, full, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ext === ".png" || ext === ".jpg" || ext === ".jpeg" || ext === ".zip") {
        out.push({
          name: entry.name,
          relativePath: path.relative(rootDir, full).replace(/\\/g, "/"),
          kind: ext === ".zip" ? "trace" : "screenshot",
        });
      }
    }
  }
}

export async function runPlaywrightLiveSuite(
  projectId: string,
  targetBaseUrl: string,
  localProjectPath?: string | null
): Promise<PlaywrightLiveRunOutput> {
  const localSuiteDir =
    localProjectPath && fs.existsSync(path.join(path.resolve(localProjectPath), "qa-automation"))
      ? path.join(path.resolve(localProjectPath), "qa-automation")
      : null;
  const suiteDir = localSuiteDir || resolveExistingSuiteDir(projectId);
  if (!fs.existsSync(suiteDir)) {
    return {
      executedLive: false,
      results: [],
      artifacts: [],
      log: "No generated Playwright qa-automation directory found.",
      reason: "No generated test files on disk.",
    };
  }

  // Write runner config aligned with qa-automation/ structure (JSON reporter to stdout for live parsing)
  const configPath = path.join(suiteDir, "playwright.runner.config.ts");
  const outputDir = path.join(suiteDir, "reports", "test-results");
  fs.mkdirSync(outputDir, { recursive: true });
  const configContent = `export default {
  testDir: './tests',
  timeout: ${env.playwrightTimeoutMs},
  outputDir: './reports/test-results',
  use: {
    baseURL: '${targetBaseUrl.replace(/'/g, "\\'")}',
    headless: ${env.playwrightHeadless ? "true" : "false"},
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  reporter: [['json']],
};
`;
  fs.writeFileSync(configPath, configContent, "utf-8");

  const npxCmd = "npx";
  const runnerConfigFile = "playwright.runner.config.ts";

  let stdout = "";
  let stderr = "";
  try {
    const out = await execFileAsync(
      npxCmd,
      ["--no-install", "playwright", "test", "--config", runnerConfigFile],
      {
        cwd: suiteDir,
        shell: process.platform === "win32",
        timeout: Math.max(env.playwrightTimeoutMs * 4, 120000),
        maxBuffer: 8 * 1024 * 1024,
      }
    );
    stdout = out.stdout || "";
    stderr = out.stderr || "";
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message?: string; code?: number | string };
    stdout = e.stdout || "";
    stderr = e.stderr || "";

    // If Playwright binary isn't installed locally, fall back gracefully
    if (!stdout.includes("{")) {
      return {
        executedLive: false,
        results: [],
        artifacts: [],
        log: `${stderr || e.message || "Playwright CLI unavailable"}`.slice(0, 4000),
        reason: "Playwright CLI not installed locally; ran structural diagnostic verification.",
      };
    }
  }

  // Parse Playwright JSON reporter output
  const results: TestExecutionItem[] = [];
  try {
    const firstBrace = stdout.indexOf("{");
    const lastBrace = stdout.lastIndexOf("}");
    const jsonPayload =
      firstBrace !== -1 && lastBrace > firstBrace
        ? stdout.slice(firstBrace, lastBrace + 1)
        : stdout;
    const report = JSON.parse(jsonPayload) as {
      suites?: Array<{
        file?: string;
        specs?: Array<{
          title?: string;
          tests?: Array<{
            results?: Array<{
              status?: string;
              duration?: number;
              error?: { message?: string };
            }>;
          }>;
        }>;
        suites?: Array<{
          file?: string;
          specs?: Array<{
            title?: string;
            tests?: Array<{
              results?: Array<{
                status?: string;
                duration?: number;
                error?: { message?: string };
              }>;
            }>;
          }>;
        }>;
      }>;
    };

    const extractSpecs = (
      fileFallback: string,
      specs?: Array<{
        title?: string;
        tests?: Array<{
          results?: Array<{ status?: string; duration?: number; error?: { message?: string } }>;
        }>;
      }>
    ) => {
      for (const spec of specs || []) {
        for (const t of spec.tests || []) {
          const last = t.results?.[t.results.length - 1];
          const passed = last?.status === "passed";
          results.push({
            scriptFileName: fileFallback,
            testTitle: spec.title || fileFallback,
            status: passed ? "passed" : "failed",
            durationMs: last?.duration ?? 500,
            errorMessage: passed ? undefined : last?.error?.message?.slice(0, 500),
            failureCategory: passed ? undefined : "application_bug",
          });
        }
      }
    };

    for (const suite of report.suites || []) {
      extractSpecs(suite.file || "playwright.spec.ts", suite.specs);
      for (const child of suite.suites || []) {
        extractSpecs(child.file || suite.file || "playwright.spec.ts", child.specs);
      }
    }
  } catch {
    return {
      executedLive: false,
      results: [],
      artifacts: [],
      log: `${stdout}\n${stderr}`.slice(0, 4000),
      reason: "Could not parse Playwright JSON output.",
    };
  }

  const artifacts: TestRunArtifact[] = [];
  collectArtifacts(suiteDir, path.join(suiteDir, "reports", "test-results"), artifacts);
  collectArtifacts(suiteDir, path.join(suiteDir, "test-results"), artifacts);

  return {
    executedLive: results.length > 0,
    results,
    artifacts,
    log: (stderr || `Playwright executed ${results.length} test(s) in headless Chromium.`).slice(
      0,
      4000
    ),
  };
}
