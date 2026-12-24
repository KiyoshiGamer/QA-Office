import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { env } from "../config/env.js";
import type { InlineSourceFile, ProjectRecord } from "../types/index.js";

const execFileAsync = promisify(execFile);

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  "coverage",
  ".venv",
  "venv",
  "__pycache__",
  ".cache",
  ".turbo",
  "playwright-report",
  "test-results",
]);

const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".sql",
  ".prisma",
  ".graphql",
  ".gql",
  ".html",
  ".css",
  ".scss",
  ".md",
  ".yaml",
  ".yml",
  ".env.example",
  ".py",
  ".go",
  ".java",
  ".cs",
  ".rb",
  ".php",
  ".vue",
  ".svelte",
]);

export interface ScannedFile {
  relativePath: string;
  sizeBytes: number;
  content: string;
}

export interface QaAutomationDetection {
  hasQaAutomationDir: boolean;
  existingTestDirs: string[];
  existingQaFiles: string[];
  missingQaFolders: string[];
  recommendation: "create_qa_automation_scaffold" | "extend_existing_qa_automation";
}

export interface WorkspaceSnapshot {
  workspacePath: string;
  fileCount: number;
  fileTree: string[];
  sampledFiles: ScannedFile[];
  heuristics: {
    techStack: string[];
    frontendComponents: { name: string; path: string; purpose: string }[];
    backendRoutes: { method: string; path: string; file: string; summary: string }[];
    apiEndpoints: { method: string; endpoint: string; authRequired: boolean; description: string }[];
    databaseModels: { name: string; file: string; fields: string[] }[];
    authMechanisms: string[];
    existingFeatures: string[];
    qaAutomation: QaAutomationDetection;
  };
}

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

export async function prepareProjectWorkspace(project: ProjectRecord): Promise<string> {
  ensureDir(env.workspacesDir);
  const projectWorkspace = path.join(env.workspacesDir, project.id);

  if (project.source_type === "local_path" && project.local_path) {
    const resolved = path.resolve(project.local_path);
    if (fs.existsSync(resolved)) {
      return resolved;
    }
  }

  if (project.source_type === "inline_files" && project.inline_files.length > 0) {
    fs.rmSync(projectWorkspace, { recursive: true, force: true });
    ensureDir(projectWorkspace);
    for (const file of project.inline_files) {
      const safeRel = file.path.replace(/^[/\\]+/, "").replace(/\.\./g, "");
      const dest = path.join(projectWorkspace, safeRel);
      ensureDir(path.dirname(dest));
      fs.writeFileSync(dest, file.content, "utf-8");
    }
    return projectWorkspace;
  }

  if (project.source_type === "github" && project.repo_url) {
    const cloneUrl = buildAuthenticatedGitUrl(project.repo_url);
    // Clone if not already cloned
    if (!fs.existsSync(projectWorkspace) || fs.readdirSync(projectWorkspace).length === 0) {
      ensureDir(projectWorkspace);
      try {
        await execFileAsync(
          "git",
          ["clone", "--depth", "1", "--branch", project.branch || "main", cloneUrl, projectWorkspace],
          { timeout: 45000 }
        );
        return projectWorkspace;
      } catch {
        // Retry without explicit branch (uses repo default branch)
        try {
          fs.rmSync(projectWorkspace, { recursive: true, force: true });
          ensureDir(projectWorkspace);
          await execFileAsync("git", ["clone", "--depth", "1", cloneUrl, projectWorkspace], {
            timeout: 45000,
          });
          return projectWorkspace;
        } catch (cloneErr) {
          console.warn(
            "[RepoService] Git clone unavailable or failed, writing repository metadata stub:",
            (cloneErr as Error).message
          );
          seedFallbackStub(projectWorkspace, project);
          return projectWorkspace;
        }
      }
    }
    // Keep existing cloned repo updated with origin
    if (fs.existsSync(path.join(projectWorkspace, ".git"))) {
      try {
        await execFileAsync("git", ["fetch", "origin", project.branch || "main"], {
          cwd: projectWorkspace,
          timeout: 20000,
        });
      } catch {
        // Ignore offline/fetch failure and use existing workspace
      }
    }
    return projectWorkspace;
  }

  // Fallback workspace with starter context if nothing exists on disk yet
  ensureDir(projectWorkspace);
  if (fs.readdirSync(projectWorkspace).length === 0) {
    seedFallbackStub(projectWorkspace, project);
  }
  return projectWorkspace;
}

function buildAuthenticatedGitUrl(repoUrl: string): string {
  if (!env.githubToken) return repoUrl;
  try {
    const parsed = new URL(repoUrl);
    if (parsed.hostname.includes("github.com") && !parsed.username) {
      parsed.username = "x-access-token";
      parsed.password = env.githubToken;
      return parsed.toString();
    }
  } catch {
    // Keep original string if SSH or custom format
  }
  return repoUrl;
}

function seedFallbackStub(dir: string, project: ProjectRecord): void {
  const readme = `# ${project.name}\nRepository: ${project.repo_url || "Local / Uploaded Source"}\nBranch: ${project.branch}\nTarget URL: ${project.target_base_url}\n`;
  fs.writeFileSync(path.join(dir, "PROJECT_MANIFEST.md"), readme, "utf-8");
}

export function scanWorkspaceDirectory(
  rootDir: string,
  inlineFallback: InlineSourceFile[] = []
): WorkspaceSnapshot {
  const fileTree: string[] = [];
  const sampledFiles: ScannedFile[] = [];
  const maxSampledFiles = 45;
  const maxFileChars = 6000;

  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, "/");

      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        fileTree.push(relPath);
        const ext = path.extname(entry.name).toLowerCase();
        const isConfigFile =
          entry.name === "package.json" ||
          entry.name === "Dockerfile" ||
          entry.name === "schema.sql";

        if ((TEXT_EXTENSIONS.has(ext) || isConfigFile) && sampledFiles.length < maxSampledFiles) {
          try {
            const stat = fs.statSync(fullPath);
            if (stat.size <= 250_000) {
              const raw = fs.readFileSync(fullPath, "utf-8");
              sampledFiles.push({
                relativePath: relPath,
                sizeBytes: stat.size,
                content: raw.slice(0, maxFileChars),
              });
            }
          } catch {
            // Skip unreadable file
          }
        }
      }
    }
  };

  walk(rootDir);

  if (sampledFiles.length === 0 && inlineFallback.length > 0) {
    for (const f of inlineFallback) {
      fileTree.push(f.path);
      sampledFiles.push({
        relativePath: f.path,
        sizeBytes: Buffer.byteLength(f.content, "utf-8"),
        content: f.content.slice(0, maxFileChars),
      });
    }
  }

  const heuristics = extractCodebaseHeuristics(fileTree, sampledFiles);

  return {
    workspacePath: rootDir,
    fileCount: fileTree.length,
    fileTree: fileTree.slice(0, 250),
    sampledFiles,
    heuristics,
  };
}

function extractCodebaseHeuristics(fileTree: string[], files: ScannedFile[]) {
  const techStack = new Set<string>();
  const frontendComponents: { name: string; path: string; purpose: string }[] = [];
  const backendRoutes: { method: string; path: string; file: string; summary: string }[] = [];
  const apiEndpoints: {
    method: string;
    endpoint: string;
    authRequired: boolean;
    description: string;
  }[] = [];
  const databaseModels: { name: string; file: string; fields: string[] }[] = [];
  const authMechanisms = new Set<string>();
  const existingFeatures = new Set<string>();

  for (const file of files) {
    const p = file.relativePath;
    const content = file.content;

    // Detect tech stack from package.json
    if (p.endsWith("package.json")) {
      try {
        const pkg = JSON.parse(content) as {
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        };
        const deps = { ...pkg.dependencies, ...pkg.devDependencies };
        if (deps.react) techStack.add("React");
        if (deps.next) techStack.add("Next.js");
        if (deps.express) techStack.add("Express.js");
        if (deps.pg || deps.prisma || deps.sequelize || deps.typeorm) techStack.add("PostgreSQL");
        if (deps.tailwindcss) techStack.add("Tailwind CSS");
        if (deps.typescript) techStack.add("TypeScript");
        if (deps["@playwright/test"] || deps.playwright) techStack.add("Playwright");
        if (deps.jsonwebtoken) authMechanisms.add("JWT (JSON Web Tokens)");
        if (deps.passport) authMechanisms.add("Passport.js OAuth/Session");
        if (deps["next-auth"]) authMechanisms.add("NextAuth Session Auth");
        if (deps.bcrypt || deps.bcryptjs) authMechanisms.add("Bcrypt Password Hashing");
      } catch {
        // Ignore malformed package.json
      }
    }

    // Frontend components / pages
    if (/\.(tsx|jsx|vue|svelte)$/.test(p)) {
      const base = path.basename(p, path.extname(p));
      frontendComponents.push({
        name: base === "page" ? path.basename(path.dirname(p)) + " Page" : base,
        path: p,
        purpose: p.includes("page.") ? "Application route view" : "UI Component",
      });
    }

    // Express / Node API routes
    const routeRegex =
      /(?:router|app)\.(get|post|put|patch|delete)\s*\(\s*["'`]([^"'`]+)["'`]/gi;
    let routeMatch: RegExpExecArray | null;
    while ((routeMatch = routeRegex.exec(content)) !== null) {
      const method = routeMatch[1].toUpperCase();
      const routePath = routeMatch[2];
      const hasAuth = /auth|protect|verifyToken|requireAuth|jwt/i.test(content);
      backendRoutes.push({
        method,
        path: routePath,
        file: p,
        summary: `${method} handler in ${path.basename(p)}`,
      });
      apiEndpoints.push({
        method,
        endpoint: routePath,
        authRequired: hasAuth,
        description: `Detected ${method} endpoint on ${routePath}`,
      });
    }

    // SQL tables / DB models
    const tableRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?([a-zA-Z0-9_]+)["`]?/gi;
    let tableMatch: RegExpExecArray | null;
    while ((tableMatch = tableRegex.exec(content)) !== null) {
      databaseModels.push({
        name: tableMatch[1],
        file: p,
        fields: ["id", "created_at"],
      });
    }

    // Prisma models
    const prismaRegex = /model\s+([A-Z][a-zA-Z0-9_]+)\s*\{/g;
    let prismaMatch: RegExpExecArray | null;
    while ((prismaMatch = prismaRegex.exec(content)) !== null) {
      databaseModels.push({
        name: prismaMatch[1],
        file: p,
        fields: [],
      });
    }

    // Auth hints
    if (/jwt|jsonwebtoken|bearer/i.test(content)) authMechanisms.add("Bearer / JWT Authentication");
    if (/oauth|github|google.*auth/i.test(content)) authMechanisms.add("OAuth Provider Integration");
    if (/session|cookie-parser|express-session/i.test(content)) authMechanisms.add("Cookie/Session Auth");
    if (/login|signin|register|signup/i.test(p)) existingFeatures.add("User Authentication & Onboarding");
    if (/dashboard/i.test(p)) existingFeatures.add("Main Dashboard Overview");
    if (/kanban|board|ticket/i.test(p)) existingFeatures.add("Kanban Workflow Management");
    if (/agent/i.test(p)) existingFeatures.add("Dynamic AI Agent Configuration");
  }

  if (fileTree.some((f) => f.endsWith(".ts") || f.endsWith(".tsx"))) techStack.add("TypeScript");
  if (fileTree.some((f) => f.endsWith(".sql"))) techStack.add("SQL Database");

  // Detect whether qa-automation/ or other test folders already exist in the repository
  const normalizedTree = fileTree.map((f) => f.replace(/\\/g, "/"));
  const existingQaFiles = normalizedTree.filter(
    (f) => f.startsWith("qa-automation/") || /(^|\/)playwright\.config\.(ts|js|mjs)$/i.test(f)
  );
  const hasQaAutomationDir = normalizedTree.some((f) => f.startsWith("qa-automation/"));

  const existingTestDirs = Array.from(
    new Set(
      normalizedTree
        .map((f) => f.split("/")[0])
        .filter((top) =>
          /^(qa-automation|tests?|e2e|cypress|__tests__|playwright)$/i.test(top)
        )
    )
  );

  const expectedQaFolders = [
    ".github/workflows",
    "config",
    "data",
    "fixtures",
    "pages",
    "api",
    "tests/e2e",
    "tests/api",
    "tests/smoke",
    "utils",
  ];
  const missingQaFolders = expectedQaFolders.filter(
    (folder) => !normalizedTree.some((f) => f.startsWith(`qa-automation/${folder}/`))
  );

  const qaAutomation: QaAutomationDetection = {
    hasQaAutomationDir,
    existingTestDirs,
    existingQaFiles: existingQaFiles.slice(0, 50),
    missingQaFolders,
    recommendation: hasQaAutomationDir
      ? "extend_existing_qa_automation"
      : "create_qa_automation_scaffold",
  };

  if (hasQaAutomationDir) {
    existingFeatures.add(
      `Existing qa-automation/ Playwright Suite (${existingQaFiles.length} file(s))`
    );
  }

  return {
    techStack: Array.from(techStack),
    frontendComponents: frontendComponents.slice(0, 20),
    backendRoutes: backendRoutes.slice(0, 25),
    apiEndpoints: apiEndpoints.slice(0, 25),
    databaseModels: databaseModels.slice(0, 20),
    authMechanisms: Array.from(authMechanisms),
    existingFeatures: Array.from(existingFeatures),
    qaAutomation,
  };
}
