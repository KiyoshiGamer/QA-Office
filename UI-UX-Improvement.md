# Refactor QA-Office UI/UX – GitHub Repository-Inspired Project Workspace

Redesign the existing QA-Office frontend to follow the navigation and usability concepts of GitHub repository pages.

**Reference:** The provided GitHub screenshot demonstrates the desired project navigation and organization. The existing QA-Office screenshot represents the current UI that needs to be improved.

## 1. Design Direction

- GitHub-inspired project navigation.
- Vercel-inspired dark interface.
- Clean, minimal, professional SaaS design.
- Easy navigation for junior QA engineers and developers.
- Avoid excessive information, unnecessary cards, and complicated workflows.
- Maintain consistent spacing, typography, borders, and component styling.

## 2. Application Navigation

Create a global application header containing:
- QA-Office logo and application name.
- Project switcher.
- User profile.
- Workspace settings.

When a project is selected, display project-specific navigation:

1. Overview
2. Kanban Board
3. Test Cases
4. Agents
5. Test Runs & Reports
6. Requirements
7. Settings

Use a GitHub repository-style horizontal navigation bar with clear active states and icons.

## 3. Project Management

Implement a proper project selector.

Users should be able to:
- Create projects.
- Switch between projects.
- View all existing projects.
- Connect GitHub repositories.
- Connect local project folders.
- Configure project-specific settings.

Every project must have isolated test cases, tasks, requirements, execution history, and agent configurations.

## 4. Page Responsibilities

**Overview**
- Project information.
- Repository connection status.
- Latest scan status.
- Test coverage.
- Passed and failed tests.
- Agent activity.
- Recent executions.
- QA health summary.

**Kanban Board**
- Display AI orchestration tasks.
- Support the existing seven-step QA workflow.
- Track task progress.
- Allow users to inspect task details and agent activity.

**Test Cases**
- Display generated and manually created test cases.
- Support categories, priorities, steps, expected results, and status.
- Allow editing and organization.

**Agents**
- Display configured AI agents.
- Configure individual models and thinking effort.
- Edit system prompts.
- Configure agent responsibilities.
- Enable or disable agents.

**Test Runs & Reports**
- Execution history.
- Playwright results.
- Passed, failed, and skipped tests.
- Screenshots and execution logs.
- Generated QA reports.

**Requirements**
- Upload SRS, BRD, and other requirement documents.
- Manage uploaded documents.
- Display requirement-to-test-case traceability.

**Settings**
Organize settings into:
- General
- Repository
- Requirements
- Scanning
- AI Configuration
- Test Environment
- Integrations
- Notifications

## 5. Important Technical Requirements

- Keep the existing PERN stack (PostgreSQL, Express.js, React, Node.js).
- Preserve existing backend functionality and API integrations.
- Reuse existing components and services where appropriate.
- Do not replace working functionality with mock data.
- Do not introduce unnecessary dependencies.
- Maintain project isolation in database queries and API endpoints.
- Make the interface responsive.
- Ensure navigation works correctly with routing and browser refresh.
- Preserve existing AI orchestration and Playwright functionality.

## 6. Implementation Approach

First inspect the existing frontend structure, routes, components, API endpoints, database models, and project relationships.

Then implement the new application shell and navigation before refactoring individual pages.

Do not rebuild the entire application from scratch.

Prioritize:
1. Global application layout.
2. Project selector.
3. Project-specific navigation.
4. Overview.
5. Kanban Board.
6. Test Cases.
7. Agents.
8. Test Runs & Reports.
9. Requirements.
10. Settings.

The final result should feel like a professional GitHub-inspired QA management workspace, not a seven-step setup wizard.