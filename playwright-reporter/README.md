# QA Office Playwright Reporter

Reusable zero-dependency Playwright custom reporter that automatically streams test execution results from external projects (both **Playwright VS Code Test Explorer** and **terminal CLI** `npx playwright test`) to QA Office.

## 1. Install or Reference the Reporter

From your external Playwright project, install the local package:

```bash
npm install -D "file:../qa-office/playwright-reporter"
```

Or reference `index.cjs` directly in `playwright.config.ts` without installing a package.

## 2. Configure QA Office API Endpoint & Integration Token

1. In QA Office, open your project -> **Settings** -> **Integrations**.
2. Enable **External Playwright Integration** and click **Generate Token**.
3. Add the endpoint and token to your external project's `.env` file (add `.env` to `.gitignore` — never commit tokens or expose them in frontend code):

```env
QA_OFFICE_API_URL=http://127.0.0.1:8008
QA_OFFICE_TOKEN=qao_pw_your_generated_token_here
```

> **VS Code Test Explorer Note:** The reporter automatically reads `.env` and `.env.local` from your Playwright config/root directory, so runs triggered from the official Playwright VS Code Extension work even when VS Code does not load your shell environment variables.

## 3. Update `playwright.config.ts` (Preserve Existing Reporters)

Add `qa-office-playwright-reporter` alongside your existing reporters so HTML/list/line reports continue working unchanged:

```ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  reporter: [
    ['html', { open: 'never' }],
    ['qa-office-playwright-reporter'],
  ],
  use: {
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});
```

## 4. Run Tests Normally

Both workflows automatically report to QA Office with zero workflow changes:

- **Terminal CLI**:
  - `npx playwright test`
  - `npx playwright test tests/e2e/login.spec.ts`
  - `npx playwright test --project=chromium`
- **VS Code Test Explorer**:
  - Click the green Run button on any test, file, or suite in the Playwright Test Explorer sidebar.

## 5. Verify Connectivity & Results

Check your token and connection before running tests:

```bash
curl -H "Authorization: Bearer $QA_OFFICE_TOKEN" http://127.0.0.1:8008/api/integrations/playwright/ping
```

Then run a test and open **External Test Runs** in your QA Office project to view execution metrics, failure classifications, screenshots, traces, and GitHub Issues.

> **Failure Safety:** If QA Office is offline or unreachable, the reporter logs a single non-fatal warning and never changes Playwright's test results or exit code.
