import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { input, verify } from "./verify.js";
export async function start(transport = new StdioServerTransport()) {
  const server = new McpServer({ name: "noshashi-payment", version: "1.0.0" });
  server.registerTool(
    "verify_payment",
    {
      description:
        "Read-only preflight. Use CODE:issuer for XRPL/Stellar, mint or contract elsewhere. Amount in token units. HOLD requires review.",
      inputSchema: input,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (intent) => {
      const result = await verify(intent);
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
        structuredContent: result,
      };
    },
  );
  await server.connect(transport);
}
