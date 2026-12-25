import { Hono } from "hono";
import { createRpcHandler, type JsonRpcRequest, type McpTool } from "./rpc.js";

export function createMcpRoutes(tools: McpTool[]): Hono {
  const app = new Hono();
  const handleRpc = createRpcHandler(tools);

  app.get("/mcp", (c) => c.json({ error: "use POST" }, 405));

  app.post("/mcp", async (c) => {
    const payload = (await c.req.json().catch(() => null)) as
      JsonRpcRequest | JsonRpcRequest[] | null;
    if (!payload) {
      return c.json({ error: "body must be JSON" }, 400);
    }
    if (Array.isArray(payload)) {
      const responses = (await Promise.all(payload.map(handleRpc))).filter((r) => r !== null);
      return responses.length > 0 ? c.json(responses) : c.body(null, 202);
    }
    const response = await handleRpc(payload);
    return response === null ? c.body(null, 202) : c.json(response);
  });

  return app;
}
