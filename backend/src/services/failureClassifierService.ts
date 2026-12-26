import crypto from "node:crypto";
import { generateStructuredJson, isGeminiConfigured } from "./geminiService.js";
import type { ExternalTestStatus, FailureClassification } from "../types/index.js";

// eslint-disable-next-line no-control-regex
const ANSI_REGEX = /\x1B\[[0-?]*[ -/]*[@-~]/g;

export function stripAnsi(value: string): string {
  return value.replace(ANSI_REGEX, "");
}

export function extractExpectedActual(rawError: string | null | undefined): {
  expected: string | null;
  actual: string | null;
} {
  if (!rawError) return { expected: null, actual: null };
  const clean = stripAnsi(rawError);

  const expectedMatch = clean.match(
    /Expected(?:\s+(?:string|pattern|substring|value|number|length|status))?:\s*(.+)/i
  );
  const receivedMatch = clean.match(
    /(?:Received|Actual)(?:\s+(?:string|value|number|length|status))?:\s*(.+)/i
  );

  return {
    expected: expectedMatch ? expectedMatch[1].trim().slice(0, 500) : null,
    actual: receivedMatch ? receivedMatch[1].trim().slice(0, 500) : null,
  };
}

export function computeFailureFingerprint(
  filePath: string,
  fullTitle: string,
  errorMessage: string | null | undefined
): string {
  const normFile = filePath.replace(/\\/g, "/").trim().toLowerCase();
  const normTitle = fullTitle.trim().toLowerCase().replace(/\s+/g, " ");
  const cleanErr = stripAnsi(errorMessage || "")
    .split(/\r?\n/)
    .slice(0, 3)
    .join(" ")
    .toLowerCase()
    // Strip volatile values (timestamps, UUIDs, ms timings, ports, line/col numbers)
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g, "<uuid>")
    .replace(/\d{4}-\d{2}-\d{2}t\d{2}:\d{2}:\d{2}(?:\.\d+)?z?/g, "<ts>")
    .replace(/\b\d+(?:\.\d+)?\s?ms\b/g, "<ms>")
    .replace(/:\d+:\d+/g, ":<line>:<col>")
    .replace(/localhost:\d+/g, "localhost:<port>")
    .replace(/127\.0\.0\.1:\d+/g, "127.0.0.1:<port>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);

  return crypto
    .createHash("sha256")
    .update(`${normFile}|${normTitle}|${cleanErr}`)
    .digest("hex")
    .slice(0, 24);
}

interface ClassificationOutput {
  classification: FailureClassification;
  reason: string;
  confidence: number;
  expectedResult: string | null;
  actualResult: string | null;
}

const TEST_SCRIPT_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  {
    re: /\b(ReferenceError|SyntaxError|RangeError|EvalError|URIError)\b/i,
    reason: "JavaScript/TypeScript runtime or syntax error inside test script.",
  },
  {
    re: /\bTypeError:\s*(Cannot read properties of|.*is not a function|.*is not iterable|.*is not a constructor)/i,
    reason: "TypeError thrown in test automation code.",
  },
  {
    re: /can be only used with Locator object|was called with undefined|Expected a Locator|matcher.*requires a Locator/i,
    reason: "Playwright assertion was called with an undefined or invalid locator in the test script.",
  },
  {
    re: /\bstrict mode violation\b|resolved to \d+ elements/i,
    reason: "Playwright locator strict-mode violation (selector matched multiple elements).",
  },
  {
    re: /\b(Invalid selector|Unsupported token|Unexpected token|Malformed selector|Unknown engine)\b/i,
    reason: "Malformed or invalid selector syntax in test script.",
  },
  {
    re: /\bCannot find module\b|\bERR_MODULE_NOT_FOUND\b|\bfailed to compile\b/i,
    reason: "Missing import or compilation failure in test suite.",
  },
  {
    re: /\bfixture\b.*threw|test\.use\(|expect\(\)\s+is not defined/i,
    reason: "Playwright fixture or test hook configuration error.",
  },
];

const INFRA_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  {
    re: /Executable doesn't exist|Please run the following command to download new browsers/i,
    reason: "Playwright browser binary is missing on the execution machine.",
  },
  {
    re: /browserType\.launch|Failed to launch|Protocol error|Target page, context or browser has been closed|Browser has been closed/i,
    reason: "Playwright browser process crashed or closed unexpectedly.",
  },
  {
    re: /\b(ENOSPC|ENOMEM|SIGKILL|SIGTERM|spawn EACCES|spawn ENOENT)\b/i,
    reason: "Host infrastructure or OS resource failure during test execution.",
  },
];

const ENV_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  {
    re: /\b(ERR_CONNECTION_REFUSED|ECONNREFUSED|ERR_NAME_NOT_RESOLVED|ENOTFOUND|ECONNRESET|ERR_CONNECTION_RESET|ERR_CONNECTION_TIMED_OUT|ERR_CERT_|net::ERR_)\b/i,
    reason: "Target application or network endpoint was unreachable (environment issue).",
  },
  {
    re: /page\.goto:\s*Timeout\s+\d+ms\s+exceeded/i,
    reason: "Initial navigation to target environment timed out.",
  },
  {
    re: /\b(502 Bad Gateway|503 Service Unavailable|504 Gateway Timeout|429 Too Many Requests)\b/i,
    reason: "Upstream environment returned transient gateway/availability error.",
  },
];

const APP_BUG_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  {
    re: /expect\([^)]*\)\.(?:not\.)?(?:toBeVisible|toBeHidden|toHaveText|toContainText|toHaveURL|toHaveTitle|toHaveValue|toHaveAttribute|toHaveCount|toBeEnabled|toBeDisabled|toBeChecked|toBe|toEqual|toStrictEqual|toContain|toMatch|toBeTruthy|toBeFalsy|toBeGreaterThan|toBeLessThan)/i,
    reason: "Playwright assertion failed against actual application behavior.",
  },
  {
    re: /Expected(?:\s+(?:string|pattern|substring|value))?:[\s\S]*?(?:Received|Actual)/i,
    reason: "Application output did not match expected assertion value.",
  },
  {
    re: /\b500 Internal Server Error\b|\bstatus\(\)\s+500\b|Unhandled Runtime Error|Application error:/i,
    reason: "Application returned an internal server or unhandled runtime error.",
  },
];

function classifyDeterministic(
  status: ExternalTestStatus,
  cleanError: string,
  cleanStack: string
): { classification: FailureClassification; reason: string; confidence: number } {
  const combined = `${cleanError}\n${cleanStack}`;

  // Order matters: infra -> env -> test script -> application bug
  for (const p of INFRA_PATTERNS) {
    if (p.re.test(combined)) {
      return { classification: "infrastructure_failure", reason: p.reason, confidence: 0.95 };
    }
  }
  for (const p of ENV_PATTERNS) {
    if (p.re.test(combined)) {
      return { classification: "environment_issue", reason: p.reason, confidence: 0.92 };
    }
  }
  for (const p of TEST_SCRIPT_PATTERNS) {
    if (p.re.test(combined)) {
      return { classification: "test_script_error", reason: p.reason, confidence: 0.92 };
    }
  }
  for (const p of APP_BUG_PATTERNS) {
    if (p.re.test(combined)) {
      return { classification: "application_bug", reason: p.reason, confidence: 0.9 };
    }
  }

  if (status === "timedOut" || /Test timeout of \d+ms exceeded/i.test(combined)) {
    if (/locator\.|waiting for locator|waiting for selector/i.test(combined)) {
      return {
        classification: "application_bug",
        reason: "Timed out waiting for expected UI element/state in application.",
        confidence: 0.65,
      };
    }
    return {
      classification: "environment_issue",
      reason: "Test timed out before completing; may be slow environment or hanging request.",
      confidence: 0.6,
    };
  }

  return {
    classification: "application_bug",
    reason: "Test failed with an unexpected runtime/assertion error.",
    confidence: 0.65,
  };
}

export async function classifyTestFailure(input: {
  title: string;
  fullTitle: string;
  filePath: string;
  status: ExternalTestStatus;
  errorMessage?: string | null;
  errorStack?: string | null;
  expectedResult?: string | null;
  actualResult?: string | null;
  projectId?: string;
}): Promise<ClassificationOutput> {
  const cleanError = stripAnsi(input.errorMessage || "");
  const cleanStack = stripAnsi(input.errorStack || "");
  const extracted = extractExpectedActual(cleanError);
  const expectedResult = input.expectedResult || extracted.expected;
  const actualResult = input.actualResult || extracted.actual;

  const base = classifyDeterministic(input.status, cleanError, cleanStack);

  // Only invoke AI when deterministic heuristics are ambiguous (confidence < 0.8)
  if (base.confidence < 0.8 && isGeminiConfigured()) {
    try {
      const aiRes = await generateStructuredJson<{
        classification: FailureClassification;
        reason: string;
        confidence: number;
      }>({
        projectId: input.projectId,
        agentSlug: "execution_investigator",
        systemInstruction:
          'You are a QA triage classifier. Classify a Playwright test failure into exactly one of: "application_bug", "test_script_error", "environment_issue", "infrastructure_failure". Return JSON: {"classification": string, "reason": string, "confidence": number}.',
        userPrompt: JSON.stringify({
          test: input.fullTitle,
          filePath: input.filePath,
          status: input.status,
          errorMessage: cleanError.slice(0, 1500),
          errorStack: cleanStack.slice(0, 1500),
        }),
        maxOutputTokens: 300,
        timeoutMs: 12000,
      });

      const validClasses: FailureClassification[] = [
        "application_bug",
        "test_script_error",
        "environment_issue",
        "infrastructure_failure",
      ];
      if (aiRes.data && validClasses.includes(aiRes.data.classification)) {
        return {
          classification: aiRes.data.classification,
          reason: aiRes.data.reason || base.reason,
          confidence: Number(aiRes.data.confidence) || 0.8,
          expectedResult,
          actualResult,
        };
      }
    } catch {
      // Never block ingestion on AI failure; keep deterministic result
    }
  }

  return {
    ...base,
    expectedResult,
    actualResult,
  };
}
