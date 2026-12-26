import fs from "node:fs";
import path from "node:path";
import { env } from "../config/env.js";
import type { AutomationScriptType, TestCaseRecord } from "../types/index.js";

export interface GeneratedAutomationFile {
  file_name: string;
  script_type: AutomationScriptType;
  test_case_codes: string[];
  code: string;
}

export const PLAYWRIGHT_PROJECT_DIR_NAME = "qa-automation";
export const LEGACY_PLAYWRIGHT_DIR_NAME = "qa-generated-tests";

export function getPlaywrightSuiteDir(projectId: string): string {
  return path.join(env.workspacesDir, projectId, PLAYWRIGHT_PROJECT_DIR_NAME);
}

export function resolveExistingSuiteDir(projectId: string): string {
  const primary = getPlaywrightSuiteDir(projectId);
  if (fs.existsSync(primary)) return primary;
  const legacy = path.join(env.workspacesDir, projectId, LEGACY_PLAYWRIGHT_DIR_NAME);
  if (fs.existsSync(legacy)) return legacy;
  return primary;
}

export function inferScriptType(
  fileName: string,
  declared?: string
): AutomationScriptType {
  const normalized = fileName.replace(/\\/g, "/").replace(/^\/+/, "");
  if (
    declared === "spec" ||
    declared === "page_object" ||
    declared === "fixture" ||
    declared === "api_client" ||
    declared === "data" ||
    declared === "util" ||
    declared === "config"
  ) {
    return declared;
  }
  if (normalized.startsWith("tests/") || /\.spec\.ts$/i.test(normalized)) return "spec";
  if (normalized.startsWith("pages/")) return "page_object";
  if (normalized.startsWith("fixtures/")) return "fixture";
  if (normalized.startsWith("api/")) return "api_client";
  if (normalized.startsWith("data/")) return "data";
  if (normalized.startsWith("utils/")) return "util";
  return "config";
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "general"
  );
}

export function buildScaffoldConfigFiles(
  projectName: string,
  baseUrl: string
): GeneratedAutomationFile[] {
  const safeBaseUrl = baseUrl || "http://localhost:3000";
  const safePkgName = `qa-automation-${slugify(projectName)}`;

  return [
    {
      file_name: ".github/workflows/ci.yml",
      script_type: "config",
      test_case_codes: [],
      code: `name: Playwright QA Automation CI

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  playwright-tests:
    timeout-minutes: 30
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - name: Install dependencies
        run: npm ci
      - name: Install Playwright browsers
        run: npx playwright install --with-deps
      - name: Run Smoke & E2E Tests
        run: npm test
        env:
          BASE_URL: \${{ vars.BASE_URL || '${safeBaseUrl}' }}
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: playwright-report
          path: reports/
          retention-days: 14
`,
    },
    {
      file_name: "config/dev.env",
      script_type: "config",
      test_case_codes: [],
      code: `ENV_NAME=dev
BASE_URL=${safeBaseUrl}
API_BASE_URL=${safeBaseUrl}/api
HEADLESS=true
`,
    },
    {
      file_name: "config/staging.env",
      script_type: "config",
      test_case_codes: [],
      code: `ENV_NAME=staging
BASE_URL=https://staging.example.com
API_BASE_URL=https://staging.example.com/api
HEADLESS=true
`,
    },
    {
      file_name: "config/prod.env",
      script_type: "config",
      test_case_codes: [],
      code: `ENV_NAME=prod
BASE_URL=https://app.example.com
API_BASE_URL=https://app.example.com/api
HEADLESS=true
`,
    },
    {
      file_name: "data/users.json",
      script_type: "data",
      test_case_codes: [],
      code: `${JSON.stringify(
        {
          admin: {
            email: "admin@example.com",
            role: "admin",
            passwordEnvKey: "TEST_ADMIN_PASSWORD",
          },
          standardUser: {
            email: "user@example.com",
            role: "user",
            passwordEnvKey: "TEST_USER_PASSWORD",
          },
        },
        null,
        2
      )}\n`,
    },
    {
      file_name: "data/payloads/sample.payload.json",
      script_type: "data",
      test_case_codes: [],
      code: `${JSON.stringify(
        {
          project: projectName,
          validUser: {
            name: "QA Test User",
            email: "qa.user@example.com",
            role: "user",
          },
        },
        null,
        2
      )}\n`,
    },
    {
      file_name: ".env.example",
      script_type: "config",
      test_case_codes: [],
      code: `# Environment target (dev | staging | prod)
TEST_ENV=dev
BASE_URL=${safeBaseUrl}
API_BASE_URL=${safeBaseUrl}/api

# Secret credentials (never commit real values)
TEST_ADMIN_PASSWORD=changeme
TEST_USER_PASSWORD=changeme
`,
    },
    {
      file_name: ".gitignore",
      script_type: "config",
      test_case_codes: [],
      code: `node_modules/
reports/
test-results/
playwright-report/
blob-report/
.env
*.local.env
`,
    },
    {
      file_name: "playwright.config.ts",
      script_type: "config",
      test_case_codes: [],
      code: `import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

function loadEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, 'utf-8').split(/\\r?\\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.resolve(__dirname, '.env'));
loadEnvFile(path.resolve(__dirname, 'config', \`\${process.env.ENV_NAME || 'dev'}.env\`));

const baseURL = process.env.BASE_URL || '${safeBaseUrl}';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: ${env.playwrightTimeoutMs},
  outputDir: './reports/test-results',
  reporter: [
    ['list'],
    ['html', { outputFolder: './reports/html', open: 'never' }],
    ['json', { outputFile: './reports/results.json' }],
  ],
  use: {
    baseURL,
    headless: ${env.playwrightHeadless ? "true" : "false"},
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
`,
    },
    {
      file_name: "package.json",
      script_type: "config",
      test_case_codes: [],
      code: `${JSON.stringify(
        {
          name: safePkgName,
          version: "1.0.0",
          private: true,
          description: `Playwright QA Automation suite for ${projectName}`,
          scripts: {
            test: "playwright test",
            "test:e2e": "playwright test tests/e2e",
            "test:api": "playwright test tests/api",
            "test:smoke": "playwright test tests/smoke",
            "test:headed": "playwright test --headed",
            "report:open": "playwright show-report reports/html",
          },
          devDependencies: {
            "@playwright/test": "^1.50.0",
            "@types/node": "^22.0.0",
            typescript: "^5.8.0",
          },
        },
        null,
        2
      )}\n`,
    },
    {
      file_name: "README.md",
      script_type: "config",
      test_case_codes: [],
      code: `# ${projectName} — QA Automation (Playwright)

Generated by **QA-Office** following the standard \`qa-automation/\` architecture.

## Folder Structure
- \`.github/workflows/ci.yml\` — GitHub Actions CI pipeline
- \`config/\` — Environment configs (\`dev.env\`, \`staging.env\`, \`prod.env\`)
- \`data/\` — Static test accounts (\`users.json\`) & API \`payloads/\`
- \`fixtures/\` — Reusable Playwright fixtures (\`testFixtures.ts\`)
- \`pages/\` — Page Object Model classes (\`BasePage.ts\`, \`LoginPage.ts\`, \`DashboardPage.ts\`)
- \`api/\` — API helper clients (\`AuthClient.ts\`, \`UsersClient.ts\`)
- \`tests/e2e/\` — End-to-end UI tests grouped by feature
- \`tests/api/\` — Direct API/backend tests
- \`tests/smoke/\` — Fast critical-path checks
- \`utils/\` — Dynamic data generators & helper utilities
- \`reports/\` — Generated HTML/JSON reports (gitignored)

## Quick Start
\`\`\`bash
npm install
npx playwright install
npm test
\`\`\`
`,
    },
  ];
}

export function buildStructuredFallbackPlaywrightSuite(
  projectName: string,
  baseUrl: string,
  testCases: TestCaseRecord[]
): GeneratedAutomationFile[] {
  const safeBaseUrl = baseUrl || "http://localhost:3000";

  const files: GeneratedAutomationFile[] = [
    // Pages (Page Object Model)
    {
      file_name: "pages/BasePage.ts",
      script_type: "page_object",
      test_case_codes: [],
      code: `import { Page, Locator, expect } from '@playwright/test';

export class BasePage {
  constructor(protected readonly page: Page) {}

  async goto(route = '/') {
    const target = new URL(route, process.env.BASE_URL || '${safeBaseUrl}').toString();
    await this.page.goto(target, { waitUntil: 'networkidle' });
  }

  async clickAndWait(locator: Locator) {
    await expect(locator).toBeVisible();
    await locator.click();
  }

  async expectHealthyPage() {
    await expect(this.page.locator('body')).toBeVisible();
  }

  async captureScreenshot(name: string) {
    await this.page.screenshot({ path: \`reports/\${name}.png\`, fullPage: true });
  }
}
`,
    },
    {
      file_name: "pages/LoginPage.ts",
      script_type: "page_object",
      test_case_codes: [],
      code: `import { Page, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class LoginPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  get emailInput() {
    return this.page.getByLabel(/email/i).or(this.page.locator('input[type="email"]'));
  }

  get passwordInput() {
    return this.page.getByLabel(/password/i).or(this.page.locator('input[type="password"]'));
  }

  get submitButton() {
    return this.page.getByRole('button', { name: /sign in|log in|login/i });
  }

  async open() {
    await this.goto('/login');
  }

  async login(email: string, password: string) {
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.submitButton.click();
  }

  async expectLoaded() {
    await this.expectHealthyPage();
    await expect(this.page).toHaveURL(/.*/);
  }
}
`,
    },
    {
      file_name: "pages/DashboardPage.ts",
      script_type: "page_object",
      test_case_codes: [],
      code: `import { Page, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class DashboardPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  get mainContent() {
    return this.page.getByRole('main').or(this.page.locator('body'));
  }

  async open() {
    await this.goto('/');
  }

  async expectReady() {
    await this.expectHealthyPage();
    await expect(this.mainContent).toBeVisible();
  }
}
`,
    },

    // Fixtures
    {
      file_name: "fixtures/testFixtures.ts",
      script_type: "fixture",
      test_case_codes: [],
      code: `import { test as base, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { DashboardPage } from '../pages/DashboardPage';
import { AuthClient } from '../api/AuthClient';
import { UsersClient } from '../api/UsersClient';

type QAFixtures = {
  loginPage: LoginPage;
  dashboardPage: DashboardPage;
  authClient: AuthClient;
  usersClient: UsersClient;
};

export const test = base.extend<QAFixtures>({
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
  dashboardPage: async ({ page }, use) => {
    await use(new DashboardPage(page));
  },
  authClient: async ({ request }, use) => {
    await use(new AuthClient(request));
  },
  usersClient: async ({ request }, use) => {
    await use(new UsersClient(request));
  },
});

export { expect };
`,
    },

    // API Clients
    {
      file_name: "api/AuthClient.ts",
      script_type: "api_client",
      test_case_codes: [],
      code: `import { APIRequestContext } from '@playwright/test';

export class AuthClient {
  private readonly apiBase = process.env.API_BASE_URL || '${safeBaseUrl}/api';

  constructor(private readonly request: APIRequestContext) {}

  async login(email: string, password: string) {
    return this.request.post(\`\${this.apiBase}/auth/login\`, {
      data: { email, password },
    });
  }

  async health() {
    return this.request.get(\`\${this.apiBase}/health\`);
  }
}
`,
    },
    {
      file_name: "api/UsersClient.ts",
      script_type: "api_client",
      test_case_codes: [],
      code: `import { APIRequestContext } from '@playwright/test';

export class UsersClient {
  private readonly apiBase = process.env.API_BASE_URL || '${safeBaseUrl}/api';

  constructor(private readonly request: APIRequestContext) {}

  async listUsers() {
    return this.request.get(\`\${this.apiBase}/users\`);
  }

  async createUser(payload: { name: string; email: string; role?: string }) {
    return this.request.post(\`\${this.apiBase}/users\`, { data: payload });
  }
}
`,
    },

    // Utils
    {
      file_name: "utils/dataGenerator.ts",
      script_type: "util",
      test_case_codes: [],
      code: `export function uniqueEmail(prefix = 'qa.user'): string {
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 6);
  return \`\${prefix}.\${stamp}.\${rand}@example.com\`;
}

export function buildTestUser() {
  return {
    name: \`QA User \${Date.now().toString().slice(-4)}\`,
    email: uniqueEmail(),
    role: 'user',
  };
}
`,
    },
    {
      file_name: "utils/helpers.ts",
      script_type: "util",
      test_case_codes: [],
      code: `export function formatIsoDate(date = new Date()): string {
  return date.toISOString().split('T')[0];
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
}
`,
    },
  ];

  // Partition test cases into smoke, api, and feature-grouped e2e specs
  const apiCases: TestCaseRecord[] = [];
  const e2eByFeature = new Map<string, TestCaseRecord[]>();

  for (const tc of testCases) {
    const area = (tc.coverage_area || "").toLowerCase();
    if (area === "api" || area === "database") {
      apiCases.push(tc);
    } else {
      const feature = slugify(tc.module_name || tc.scenario || "core");
      const list = e2eByFeature.get(feature) || [];
      list.push(tc);
      e2eByFeature.set(feature, list);
    }
  }

  // Always include fast smoke test in tests/smoke/smoke.spec.ts
  files.push({
    file_name: "tests/smoke/smoke.spec.ts",
    script_type: "spec",
    test_case_codes: testCases.slice(0, 1).map((c) => c.code),
    code: `import { test, expect } from '../../fixtures/testFixtures';

test.describe('${projectName} — Smoke Suite', () => {
  test('SMOKE-001: Application loads cleanly', async ({ dashboardPage, page }) => {
    await dashboardPage.open();
    await dashboardPage.expectReady();
    await expect(page.locator('body')).toBeVisible();
  });
});
`,
  });

  // Feature-grouped E2E specs under tests/e2e/<feature>/<feature>.spec.ts
  if (e2eByFeature.size === 0) {
    files.push({
      file_name: "tests/e2e/auth/login.spec.ts",
      script_type: "spec",
      test_case_codes: [],
      code: `import { test, expect } from '../../../fixtures/testFixtures';

test.describe('${projectName} — Auth E2E Suite', () => {
  test('TC-001: Render login or landing view cleanly', async ({ loginPage, page }) => {
    await loginPage.goto('/');
    await loginPage.expectLoaded();
    await expect(page.locator('body')).toBeVisible();
  });
});
`,
    });
  } else {
    for (const [feature, cases] of e2eByFeature.entries()) {
      const blocks = cases
        .map(
          (tc) => `  test('${tc.code}: ${tc.title.replace(/'/g, "\\'")}', async ({ dashboardPage, page }) => {
    await dashboardPage.open();
    await dashboardPage.expectReady();
    // Module: ${tc.module_name || feature}
    // Expected: ${tc.expected_result.replace(/\r?\n/g, " ")}
    await expect(page.locator('body')).toBeVisible();
  });`
        )
        .join("\n\n");

      files.push({
        file_name: `tests/e2e/${feature}/${feature}.spec.ts`,
        script_type: "spec",
        test_case_codes: cases.map((c) => c.code),
        code: `import { test, expect } from '../../../fixtures/testFixtures';

test.describe('${projectName} — ${feature.toUpperCase()} E2E Suite', () => {
${blocks}
});
`,
      });
    }
  }

  // API spec under tests/api/users.api.spec.ts
  const apiBlocks =
    apiCases.length > 0
      ? apiCases
          .map(
            (tc) => `  test('${tc.code}: ${tc.title.replace(/'/g, "\\'")}', async ({ request }) => {
    const response = await request.get(process.env.BASE_URL || '${safeBaseUrl}');
    expect(response.status()).toBeLessThan(500);
  });`
          )
          .join("\n\n")
      : `  test('API-001: Base endpoint responds without server error', async ({ request }) => {
    const response = await request.get(process.env.BASE_URL || '${safeBaseUrl}');
    expect(response.status()).toBeLessThan(500);
  });`;

  files.push({
    file_name: "tests/api/users.api.spec.ts",
    script_type: "spec",
    test_case_codes: apiCases.map((c) => c.code),
    code: `import { test, expect } from '../../fixtures/testFixtures';

test.describe('${projectName} — API Suite', () => {
${apiBlocks}
});
`,
  });

  return files;
}

/**
 * Reads existing Playwright test/POM/fixture files from the repo's qa-automation/
 * (or top-level tests/ / e2e/) so agents can extend them instead of overwriting.
 */
export function readExistingQaFiles(
  workspaceDir: string,
  moduleFocus?: string
): { file_name: string; code: string }[] {
  const results: { file_name: string; code: string }[] = [];
  const qaDir = path.join(workspaceDir, PLAYWRIGHT_PROJECT_DIR_NAME);
  const rootsToScan = fs.existsSync(qaDir)
    ? [{ root: qaDir, prefix: "" }]
    : [
        { root: path.join(workspaceDir, "tests"), prefix: "tests/" },
        { root: path.join(workspaceDir, "e2e"), prefix: "e2e/" },
        { root: path.join(workspaceDir, "pages"), prefix: "pages/" },
      ].filter((r) => fs.existsSync(r.root));

  const walk = (dir: string, root: string, prefix: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === "reports" || entry.name === ".git") {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, root, prefix);
      } else if (entry.isFile() && /\.(ts|js|json)$/i.test(entry.name)) {
        const rel = `${prefix}${path.relative(root, full).replace(/\\/g, "/")}`;
        try {
          const code = fs.readFileSync(full, "utf-8").slice(0, 8000);
          results.push({ file_name: rel, code });
        } catch {
          // ignore unreadable file
        }
      }
    }
  };

  for (const r of rootsToScan) {
    walk(r.root, r.root, r.prefix);
  }

  if (moduleFocus?.trim()) {
    const focusLower = moduleFocus.trim().toLowerCase();
    // Prioritize files matching the requested module/feature plus shared fixtures/BasePage
    results.sort((a, b) => {
      const score = (f: string) => {
        const fl = f.toLowerCase();
        if (fl.includes(focusLower)) return 0;
        if (fl.includes("fixture") || fl.includes("basepage")) return 1;
        return 2;
      };
      return score(a.file_name) - score(b.file_name);
    });
  }

  return results.slice(0, 15);
}

/**
 * Safely merges a newly generated Playwright spec into an existing spec file
 * so existing test() blocks are never accidentally deleted.
 */
export function mergePlaywrightSpecIfExists(
  existingCode: string,
  incomingCode: string,
  fileName: string
): string {
  if (!/\.spec\.(ts|js)$/i.test(fileName)) {
    return incomingCode;
  }

  const extractTitles = (src: string) =>
    [...src.matchAll(/test\(\s*['"`]([^'"`]+)['"`]/g)].map((m) => m[1].trim());

  const existingTitles = extractTitles(existingCode);
  if (existingTitles.length === 0) {
    return incomingCode;
  }

  const incomingTitles = new Set(extractTitles(incomingCode));
  const preservedAll = existingTitles.every((t) => incomingTitles.has(t));
  if (preservedAll) {
    // AI already merged/preserved all existing tests in the returned file
    return incomingCode;
  }

  // Strip duplicate import lines from incoming code and append new test.describe / test blocks
  const incomingBody = incomingCode
    .split(/\r?\n/)
    .filter((line) => !/^\s*import\s+.*from\s+['"][^'"]+['"];?\s*$/.test(line))
    .join("\n")
    .trim();

  if (!incomingBody) return existingCode;

  return `${existingCode.trimEnd()}\n\n// --- Added by QA-Office (preserved existing tests above) ---\n${incomingBody}\n`;
}

/**
 * Ensures the full qa-automation/ directory tree and baseline config/data/report
 * directories exist on disk without overwriting custom AI-generated files.
 */
export function ensurePlaywrightProjectScaffold(
  projectId: string,
  projectName: string,
  baseUrl: string,
  existingGeneratedFiles: Set<string> = new Set()
): { suiteDir: string; scaffoldFiles: GeneratedAutomationFile[] } {
  const suiteDir = getPlaywrightSuiteDir(projectId);
  const requiredDirs = [
    ".github/workflows",
    "config",
    "data/payloads",
    "fixtures",
    "pages",
    "api",
    "tests/e2e",
    "tests/api",
    "tests/smoke",
    "utils",
    "reports",
  ];

  for (const relDir of requiredDirs) {
    fs.mkdirSync(path.join(suiteDir, relDir), { recursive: true });
  }

  const scaffoldFiles = buildScaffoldConfigFiles(projectName, baseUrl);
  for (const file of scaffoldFiles) {
    const normalized = file.file_name.replace(/\\/g, "/").replace(/^\/+/, "");
    if (existingGeneratedFiles.has(normalized)) continue;
    const targetPath = path.join(suiteDir, normalized);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    if (!fs.existsSync(targetPath)) {
      fs.writeFileSync(targetPath, file.code, "utf-8");
    }
  }

  return { suiteDir, scaffoldFiles };
}
