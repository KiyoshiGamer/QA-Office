# Implement Playwright Integration for QA Office

Implement a **Playwright External Test Execution Integration** in my existing QA Office application (PERN stack).

## 1. Main Objective

Allow users to run Playwright tests from external projects using either:

- Official Playwright VS Code Extension (Test Explorer).
- Terminal commands (`npx playwright test`).

Whenever tests finish, QA Office should automatically receive the execution results, analyze failures, and create GitHub Issues for genuine application bugs in the repository configured for that QA Office project.

Users should not need to manually upload test reports.

## 2. Playwright Custom Reporter

Develop a reusable custom Playwright reporter that:

- Captures passed, failed, skipped and timed-out tests.
- Captures test names, file paths, error messages, stack traces and execution duration.
- Captures browser/project information.
- Collects screenshot and trace references when available.
- Sends execution results to the QA Office API.
- Supports multiple test runs without mixing their results.

The reporter must work with both VS Code Test Explorer and terminal execution.

Preserve normal Playwright execution behavior and exit codes.

## 3. Terminal Execution Support

Support normal Playwright commands without requiring users to change their workflow.

Examples:

```bash
npx playwright test
npx playwright test tests/e2e/login.spec.ts
npx playwright test --project=chromium
```

Ensure the configured reporter is loaded during CLI execution.

Verify how the VS Code extension executes tests and ensure the custom reporter is also invoked for Test Explorer runs. Do not assume both execution methods automatically load the same configuration.

## 4. QA Office Backend

Implement secure API endpoints to receive Playwright execution reports.

Requirements:

- Authenticate external projects using project-specific integration tokens.
- Identify the correct QA Office project.
- Validate incoming test reports.
- Store test execution history.
- Associate test runs with the correct project and GitHub repository.
- Handle duplicate requests and reporting failures.
- Do not cause Playwright execution to fail if QA Office is temporarily unavailable.

## 5. GitHub Issues Automation

Use the GitHub repository configured in the QA Office project.

When a genuine application bug is identified:

- Automatically create a GitHub Issue.
- Include test name, expected result, actual result, error message and stack trace.
- Include browser and environment information.
- Attach or link available screenshots and traces.
- Add labels such as `bug`, `playwright` and `automated-test`.
- Include a reference to the QA Office test execution.

Implement duplicate detection to prevent repeated issues for the same failure.

Do not create issues for passed or skipped tests.

Distinguish application bugs from test script errors, environment problems and infrastructure failures. Provide an option for manual approval before issue creation.

## 6. QA Office UI

Add a new section called **External Test Runs** inside each project.

Display:

- Total test runs.
- Passed, failed and skipped counts.
- Pass rate.
- Execution duration.
- Test execution history.
- Failed test details.
- Error messages and screenshots.
- Links to corresponding GitHub Issues.

Add project settings for:

- Enable/disable Playwright integration.
- Generate or regenerate integration tokens.
- Configure the GitHub repository.
- Enable/disable automatic GitHub Issue creation.
- Enable/disable manual approval before creating issues.

## 7. Integration Setup

Provide clear setup instructions for connecting an external Playwright project to QA Office.

The setup should explain:

1. How to install or configure the custom reporter.
2. How to configure the QA Office API endpoint.
3. How to configure the project integration token.
4. How to update `playwright.config.ts`.
5. How to verify that test results are successfully received.

Do not expose integration tokens in frontend code or logs.

## 8. Important Architecture Rules

- Preserve the existing PERN architecture.
- Follow existing project and integration patterns.
- Do not introduce LangGraph.
- Do not unnecessarily add dependencies.
- Do not modify the external project's application functionality.
- Do not overwrite existing Playwright configurations.
- Preserve existing reporters where possible by supporting multiple reporters.
- Avoid duplicate test reporting.
- Ensure reporting failures never change the actual test result or exit code.

## 9. Testing and Verification

Verify the implementation using:

1. VS Code Playwright Test Explorer.
2. Terminal execution using `npx playwright test`.
3. A passing test.
4. A failing application test.
5. A test script failure.
6. QA Office temporarily unavailable.
7. Duplicate failure reporting.
8. GitHub Issue creation and duplicate detection.

## 10. Implementation Instructions

First inspect the existing QA Office codebase, database schema, project management, GitHub integration, authentication and navigation.

Then implement the feature following the existing architecture and coding conventions.

Do not replace existing functionality or redesign unrelated pages.

Do not consider the implementation complete until both VS Code Test Explorer and terminal execution have been verified.

Provide a summary of implemented features, modified files, database changes, setup instructions and test results.