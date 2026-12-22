import path from "node:path";
import { fileURLToPath } from "node:url";
import { Router, type Request, type Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { env } from "../config/env.js";
import {
  createMachineConnection,
  deleteMachineConnection,
  listMachineConnections,
  revokeMachineConnection,
  verifyMachineToken,
} from "../services/mcpConnectionService.js";
import { createQAOfficeMcpServer } from "../mcp/server.js";

const router = Router();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, "../..");

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization || "";
  if (header.toLowerCase().startsWith("bearer ")) {
    return header.slice(7).trim();
  }
  const alt = req.headers["x-qa-office-token"];
  return typeof alt === "string" ? alt.trim() : "";
}

// ============================================================================
// PER-MACHINE MCP CONNECTION MANAGEMENT (FOR QA-OFFICE UI)
// ============================================================================
router.get("/connections", async (_req, res, next) => {
  try {
    const connections = await listMachineConnections();
    res.json({
      connections,
      endpointUrl: `http://127.0.0.1:${env.port}/api/mcp`,
      backendRoot: BACKEND_ROOT,
    });
  } catch (err) {
    next(err);
  }
});

router.post("/connections", async (req, res, next) => {
  try {
    const schema = z.object({
      machine_name: z.string().min(2).max(120),
      client_type: z.enum(["antigravity", "claude_code", "cursor", "codex", "other"]).default("antigravity"),
      project_id: z.string().uuid().optional().nullable(),
    });
    const parsed = schema.parse(req.body);
    const { connection, token } = await createMachineConnection(parsed);

    const httpUrl = `http://127.0.0.1:${env.port}/api/mcp`;
    const stdioScript = path.join(BACKEND_ROOT, "src", "mcp", "stdio.ts");

    const command =
      parsed.client_type === "claude_code"
        ? `claude mcp add --transport http --header "Authorization: Bearer ${token}" qa-office ${httpUrl}`
        : `agy mcp add --header "Authorization: Bearer ${token}" qa-office ${httpUrl}`;

    res.status(201).json({
      connection,
      token,
      endpointUrl: httpUrl,
      command,
      snippets: {
        http: {
          mcpServers: {
            "qa-office": {
              url: httpUrl,
              headers: {
                Authorization: `Bearer ${token}`,
              },
            },
          },
        },
        stdio: {
          mcpServers: {
            "qa-office": {
              command: "npx",
              args: ["tsx", stdioScript],
              env: {
                QA_OFFICE_MACHINE_TOKEN: token,
              },
            },
          },
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post("/connections/:id/revoke", async (req, res, next) => {
  try {
    const updated = await revokeMachineConnection(req.params.id);
    if (!updated) {
      res.status(404).json({ error: "Connection not found" });
      return;
    }
    res.json({ connection: updated });
  } catch (err) {
    next(err);
  }
});

router.delete("/connections/:id", async (req, res, next) => {
  try {
    const deleted = await deleteMachineConnection(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Connection not found" });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// STREAMABLE HTTP MCP TRANSPORT (/api/mcp) — PER-MACHINE BEARER AUTH
// ============================================================================
async function handleMcpHttp(req: Request, res: Response) {
  const token = extractBearerToken(req);
  const connection = await verifyMachineToken(token);

  if (!connection) {
    res.status(401).json({
      jsonrpc: "2.0",
      error: {
        code: -32001,
        message: "Unauthorized. Provide a valid per-machine Bearer token from QA-Office MCP settings.",
      },
      id: null,
    });
    return;
  }

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  const server = createQAOfficeMcpServer(connection);

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } finally {
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

router.post("/", handleMcpHttp);
router.get("/", handleMcpHttp);
router.delete("/", handleMcpHttp);

export default router;
