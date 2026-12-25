import { Hono } from "hono";
import type { Config } from "../config.js";
import { createRpcHandler, type JsonRpcRequest } from "../mcp/rpc.js";
import { createMcpTools } from "../mcp/tools.js";
import type { Services } from "../services.js";

export function createMcpRoutes(
  config: Config,
  { notifier, notionTasks }: Pick<Services, "notifier" | "notionTasks">,
): Hono {
  const app = new Hono();
  const handleRpc = createRpcHandler(createMcpTools(config, notifier, notionTasks));

  app.get("/mcp", (c) => c.json({ error: "use POST" }, 405));

  app.post("/mcp", async (c) => {
    const payload = (await c.req.json().catch(() => null)) as
      | JsonRpcRequest
      | JsonRpcRequest[]
      | null;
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
