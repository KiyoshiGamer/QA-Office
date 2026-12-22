import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { initializeDatabase } from "../db/init.js";
import { verifyMachineToken } from "../services/mcpConnectionService.js";
import { createQAOfficeMcpServer } from "./server.js";

async function main() {
  const token = process.env.QA_OFFICE_MACHINE_TOKEN || "";
  if (!token) {
    console.error("[QA-Office MCP] Missing QA_OFFICE_MACHINE_TOKEN environment variable.");
    process.exit(1);
  }

  await initializeDatabase();
  const connection = await verifyMachineToken(token);
  if (!connection) {
    console.error("[QA-Office MCP] Invalid or revoked QA_OFFICE_MACHINE_TOKEN.");
    process.exit(1);
  }

  const server = createQAOfficeMcpServer(connection);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[QA-Office MCP] Fatal stdio error:", err);
  process.exit(1);
});
