import assert from "node:assert/strict";
import { initializeDatabase } from "../db/init.js";
import { createProject, deleteProject } from "../services/projectService.js";
import {
  classifyTestFailure,
  computeFailureFingerprint,
  extractExpectedActual,
} from "../services/failureClassifierService.js";
import {
  approveAndCreateExternalIssue,
  getExternalRunDetail,
  ingestExternalPlaywrightRun,
  listExternalRuns,
  rotatePlaywrightIntegrationToken,
  updatePlaywrightIntegration,
  verifyPlaywrightToken,
} from "../services/externalRunsService.js";
import { env } from "../config/env.js";

async function runTests() {
  await initializeDatabase();

  // 1. Deterministic failure classification & fingerprint tests
  const appBug = await classifyTestFailure({
    title: "shows dashboard heading",
    fullTitle: "Dashboard > shows dashboard heading",
    filePath: "tests/dashboard.spec.ts",
    status: "failed",
    errorMessage:
      "\x1b[31mError: expect(locator).toHaveText(expected)\nExpected string: \"Dashboard\"\nReceived string: \"500 Error\"\x1b[39m",
    errorStack: "Error: expect(locator).toHaveText\n    at tests/dashboard.spec.ts:14:5",
  });
  assert.equal(appBug.classification, "application_bug");
  assert.equal(appBug.expectedResult, '"Dashboard"');
  assert.equal(appBug.actualResult, '"500 Error"');

  const scriptErr = await classifyTestFailure({
    title: "broken selector test",
    fullTitle: "Auth > broken selector test",
    filePath: "tests/auth.spec.ts",
    status: "failed",
    errorMessage: "ReferenceError: loginButton is not defined",
    errorStack: "ReferenceError: loginButton is not defined\n    at tests/auth.spec.ts:9:3",
  });
  assert.equal(scriptErr.classification, "test_script_error");

  const locatorErr = await classifyTestFailure({
    title: "remember me toggles",
    fullTitle: "Login > remember me toggles",
    filePath: "tests/login.spec.ts",
    status: "failed",
    errorMessage: "Error: toBeChecked can be only used with Locator object, was called with undefined",
    errorStack: "",
  });
  assert.equal(locatorErr.classification, "test_script_error");

  const envErr = await classifyTestFailure({
    title: "loads homepage",
    fullTitle: "Home > loads homepage",
    filePath: "tests/home.spec.ts",
    status: "failed",
    errorMessage: "page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3001/",
    errorStack: "",
  });
  assert.equal(envErr.classification, "environment_issue");

  const infraErr = await classifyTestFailure({
    title: "launches browser",
    fullTitle: "Smoke > launches browser",
    filePath: "tests/smoke.spec.ts",
    status: "failed",
    errorMessage: "browserType.launch: Executable doesn't exist at /ms-playwright/chromium",
    errorStack: "",
  });
  assert.equal(infraErr.classification, "infrastructure_failure");

  const fp1 = computeFailureFingerprint(
    "tests\\login.spec.ts",
    "Login > rejects bad password",
    "Expected: 200 at 2026-12-26T10:00:00Z localhost:3001 (512ms) id 123e4567-e89b-12d3-a456-426614174000"
  );
  const fp2 = computeFailureFingerprint(
    "tests/login.spec.ts",
    "Login > rejects bad password",
    "Expected: 200 at 2026-12-26T11:30:00Z localhost:4002 (890ms) id 987e6543-e21b-12d3-a456-426614174999"
  );
  assert.equal(fp1, fp2, "Fingerprint must stay stable across volatile values");

  const extracted = extractExpectedActual("Expected pattern: /welcome/i\nReceived string: \"Error\"");
  assert.equal(extracted.expected, "/welcome/i");
  assert.equal(extracted.actual, '"Error"');

  console.log("[PASS] Classification & fingerprint unit assertions");

  // 2. End-to-end DB + GitHub API issue creation & duplicate detection
  const project = await createProject({
    name: "Playwright Integration Self-Test",
    source_type: "github",
    repo_url: "https://github.com/qa-office-test/demo-app",
    branch: "main",
    target_base_url: "http://localhost:3000",
  });

  const originalFetch = globalThis.fetch;
  const originalGhToken = env.githubToken;
  const ghCreatedIssues: Array<{ number: number; title: string; body: string; labels: string[] }> =
    [];
  let nextIssueNum = 101;

  // Stub GitHub REST API so we verify real request payloads & duplicate checks without touching live GitHub
  env.githubToken = "ghp_test_mock_token_for_verification";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("https://api.github.com/repos/qa-office-test/demo-app/issues")) {
      const method = (init?.method || "GET").toUpperCase();
      if (method === "POST") {
        const body = JSON.parse(String(init?.body || "{}")) as {
          title: string;
          body: string;
          labels: string[];
        };
        const num = nextIssueNum++;
        ghCreatedIssues.push({ number: num, ...body });
        return new Response(
          JSON.stringify({
            number: num,
            html_url: `https://github.com/qa-office-test/demo-app/issues/${num}`,
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        );
      }
      // GET issue state check
      return new Response(JSON.stringify({ state: "open" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.startsWith("https://api.github.com/search/issues")) {
      return new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  try {
    const rotated = await rotatePlaywrightIntegrationToken(project.id);
    assert.ok(rotated, "Token rotation must return a token");
    assert.ok(rotated.token.startsWith("qao_pw_"));
    assert.equal(rotated.config.has_token, true);
    assert.equal(rotated.config.enabled, true);

    // Enable auto GitHub issue creation WITHOUT manual approval first
    await updatePlaywrightIntegration(project.id, {
      enabled: true,
      auto_create_issues: true,
      require_manual_approval: false,
    });

    const auth = await verifyPlaywrightToken(rotated.token);
    assert.ok(auth, "Token must authenticate");
    assert.equal(auth.project.id, project.id);

    // Run 1: passed + skipped + application bug + test script error
    const run1 = await ingestExternalPlaywrightRun(auth, {
      runKey: "self-test-run-1",
      source: "cli",
      durationMs: 2400,
      environment: { os: "win32", nodeVersion: process.version, playwrightVersion: "1.50.0" },
      tests: [
        {
          title: "logs in successfully",
          fullTitle: "Login > logs in successfully",
          filePath: "tests/e2e/login.spec.ts",
          browser: "chromium",
          projectName: "chromium",
          status: "passed",
          durationMs: 500,
        },
        {
          title: "skipped legacy flow",
          fullTitle: "Login > skipped legacy flow",
          filePath: "tests/e2e/login.spec.ts",
          browser: "chromium",
          projectName: "chromium",
          status: "skipped",
          durationMs: 0,
        },
        {
          title: "displays cart total accurately",
          fullTitle: "Checkout > displays cart total accurately",
          filePath: "tests/e2e/checkout.spec.ts",
          line: 42,
          browser: "chromium",
          projectName: "chromium",
          status: "failed",
          durationMs: 1200,
          errorMessage: 'Error: expect(locator).toHaveText(expected)\nExpected: "$49.99"\nReceived: "$0.00"',
          errorStack: "Error: expect(locator).toHaveText\n    at tests/e2e/checkout.spec.ts:42:5",
          attachments: [
            {
              name: "screenshot",
              contentType: "image/png",
              path: "test-results/checkout/test-failed-1.png",
              contentBase64: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64").toString("base64"),
            },
          ],
        },
        {
          title: "bad helper call",
          fullTitle: "Checkout > bad helper call",
          filePath: "tests/e2e/checkout.spec.ts",
          line: 88,
          browser: "chromium",
          projectName: "chromium",
          status: "failed",
          durationMs: 200,
          errorMessage: "TypeError: Cannot read properties of undefined (reading 'click')",
          errorStack: "TypeError: Cannot read properties of undefined\n    at tests/e2e/checkout.spec.ts:88:12",
        },
      ],
    });

    assert.equal(run1.duplicate, false);
    assert.equal(run1.issuesCreated, 1, "Exactly 1 issue created for the application bug only");
    assert.equal(ghCreatedIssues.length, 1);
    assert.deepEqual(ghCreatedIssues[0].labels, ["bug", "playwright", "automated-test"]);
    assert.ok(ghCreatedIssues[0].body.includes("qa-office-fingerprint:"));
    assert.ok(ghCreatedIssues[0].body.includes('"$49.99"'));
    assert.ok(ghCreatedIssues[0].body.includes('"$0.00"'));
    assert.ok(ghCreatedIssues[0].body.includes("/external-runs?runId="));
    assert.ok(ghCreatedIssues[0].body.includes("/artifacts/"));

    // Duplicate runKey replay must be idempotent
    const run1Replay = await ingestExternalPlaywrightRun(auth, {
      runKey: "self-test-run-1",
      source: "cli",
      tests: [],
    });
    assert.equal(run1Replay.duplicate, true);
    assert.equal(ghCreatedIssues.length, 1, "Replay must not create duplicate GitHub issue");

    // Run 2: same application bug reported again -> must detect duplicate and NOT create a 2nd issue
    const run2 = await ingestExternalPlaywrightRun(auth, {
      runKey: "self-test-run-2",
      source: "vscode",
      durationMs: 1100,
      tests: [
        {
          title: "displays cart total accurately",
          fullTitle: "Checkout > displays cart total accurately",
          filePath: "tests/e2e/checkout.spec.ts",
          line: 42,
          browser: "chromium",
          projectName: "chromium",
          status: "failed",
          durationMs: 1100,
          errorMessage: 'Error: expect(locator).toHaveText(expected)\nExpected: "$49.99"\nReceived: "$0.00"',
          errorStack: "Error: expect(locator).toHaveText\n    at tests/e2e/checkout.spec.ts:42:5",
        },
      ],
    });
    assert.equal(run2.duplicate, false);
    assert.equal(run2.issuesCreated, 0);
    assert.equal(run2.issuesDuplicateLinked, 1);
    assert.equal(ghCreatedIssues.length, 1, "Duplicate failure must link existing issue #101");

    const run2Detail = await getExternalRunDetail(project.id, run2.run.id);
    assert.equal(run2Detail?.results[0].github_issue_status, "duplicate_linked");
    assert.equal(run2Detail?.results[0].github_issue_number, 101);

    // Run 3: switch to manual approval mode and report a brand-new application bug
    await updatePlaywrightIntegration(project.id, {
      auto_create_issues: true,
      require_manual_approval: true,
    });
    const authManual = await verifyPlaywrightToken(rotated.token);
    assert.ok(authManual);

    const run3 = await ingestExternalPlaywrightRun(authManual, {
      runKey: "self-test-run-3",
      source: "vscode",
      durationMs: 900,
      tests: [
        {
          title: "profile save returns 500 error",
          fullTitle: "Profile > profile save returns 500 error",
          filePath: "tests/e2e/profile.spec.ts",
          browser: "chromium",
          projectName: "chromium",
          status: "failed",
          durationMs: 900,
          errorMessage: "Error: expect(response.status()).toBe(200)\nExpected: 200\nReceived: 500",
        },
      ],
    });

    assert.equal(run3.issuesCreated, 0);
    assert.equal(run3.issuesPendingApproval, 1);
    assert.equal(ghCreatedIssues.length, 1, "Manual approval mode must wait for human approval");

    const run3Detail = await getExternalRunDetail(project.id, run3.run.id);
    const pendingResult = run3Detail!.results[0];
    assert.equal(pendingResult.github_issue_status, "pending_approval");

    // Approve & create issue via API service
    const approved = await approveAndCreateExternalIssue(
      project.id,
      run3.run.id,
      pendingResult.id
    );
    assert.equal(approved.duplicate, false);
    assert.equal(approved.result.github_issue_status, "created");
    assert.equal(approved.result.github_issue_number, 102);
    assert.equal(ghCreatedIssues.length, 2);

    // Summary metrics check
    const listed = await listExternalRuns(project.id);
    assert.equal(listed.summary.totalRuns, 3);
    assert.equal(listed.summary.passed, 1);
    assert.equal(listed.summary.skipped, 1);
    assert.equal(listed.summary.failed, 4);
    assert.equal(listed.summary.issuesCreated, 2);

    console.log("[PASS] Ingestion, duplicate detection, manual approval, and GitHub Issue assertions");
  } finally {
    globalThis.fetch = originalFetch;
    env.githubToken = originalGhToken;
    await deleteProject(project.id);
  }
}

runTests()
  .then(() => {
    console.log("ALL SELF-TESTS PASSED");
    process.exit(0);
  })
  .catch((err) => {
    console.error("SELF-TEST FAILED:", err);
    process.exit(1);
  });
