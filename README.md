# QA-Office (PERN Stack)

QA-Office is an AI-powered QA orchestration platform built on the **PERN Stack** (**PostgreSQL**, **Express.js**, **React**, **Node.js**) with **Playwright** and **Dynamic Customizable AI Agents**.

## Main QA-Office 7-Step Workflow

1. **Connect project repository** *(Source code)* — Connect a GitHub repository, local source folder, or inline source files.
2. **AI scans the entire codebase** *(Codebase analysis)* — Scans frontend components, backend routes, APIs, database models, authentication, and QA risk areas.
3. **Upload requirements document** *(Requirements input)* — Upload SRS, user stories, PRD, or API spec files (`.md`, `.txt`, `.json`, `.csv`) or paste requirements directly.
4. **Generate test cases** *(Test planning)* — Produces prioritized test scenarios, steps, expected results, and coverage mappings.
5. **Generate E2E automation scripts** *(Test automation)* — Generates Playwright TypeScript specs & Page Object Model (POM) classes grounded in the scanned codebase and requirements.
6. **Populate Kanban board** *(Orchestration)* — Organizes all tasks across `Codebase`, `Planning`, `Automation`, `Execution`, and `Review & Report` columns and assigns them to dynamic AI agents.
7. **Execute, review, and report** *(QA results)* — Runs automated tests with a native Node.js self-healing retry loop, investigates failures, compiles an executive QA report, and stages human-approved GitHub issues.

## Dynamic AI Agents

All AI agents are stored in PostgreSQL (`agents` table) and editable directly from the **Dynamic Agents Studio** in the UI or via `/api/agents`:
- **Revise base system instructions** with automatic versioned revision history.
- **Add, toggle, edit, or delete additional instruction rules** on any agent.
- **Create custom specialized agents** assigned to any workflow stage (automatically composed into that stage's prompt at runtime).
- **Reset to default** anytime.

## Technology Stack (PERN)

- **PostgreSQL** (`pg`) — Projects, codebase scans, requirements documents, test cases, Playwright scripts, Kanban tickets, test runs, QA reports, and dynamic agents with instruction history.
- **Express.js + Node.js (TypeScript)** (`backend/`) — REST API, multipart document uploads (`multer`), repository scanner, native 7-stage QA pipeline orchestrator, and Gemini AI integration (`@google/genai`).
- **React (Next.js App Router + Tailwind CSS)** (`frontend/`) — 7-Step Workflow workspace, 5-column Kanban board, and Dynamic Agent Studio.

## Quickstart

### 1. Configure Environment
Copy `.env.example` to `.env` and set your PostgreSQL `DATABASE_URL` and `GEMINI_API_KEY`:
```env
DATABASE_URL=postgresql://postgres:your_password@localhost:5432/qa_office
GEMINI_API_KEY=your_actual_gemini_api_key
APP_PORT=8008
```

### 2. Install Dependencies & Initialize PostgreSQL
```powershell
npm --prefix backend install
npm --prefix frontend install
npm run db:init
```

### 3. Start Backend (Express + Node.js on Port 8008)
```powershell
npm run dev:backend
```

### 4. Start Frontend (React on Port 3000)
```powershell
npm run dev:frontend
```
Open `http://localhost:3000`.
