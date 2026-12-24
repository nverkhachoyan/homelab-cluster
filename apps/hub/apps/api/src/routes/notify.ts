import { Hono } from "hono";
import type {
  NotifyMode,
  NotifyRequest,
  NotifyResponse,
  TaskPriority,
} from "@hub/shared";
import type { AlexaService } from "../alexa.js";
import type { Config } from "../config.js";
import type { NotionTasksService } from "../notion.js";
import { isInQuietHours } from "../quiet-hours.js";

const MCP_PROTOCOL_VERSION = "2025-06-18";

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export function createNotifyRoutes(
  config: Config,
  alexa: AlexaService,
  notionTasks: NotionTasksService,
): Hono {
  const app = new Hono();

  const messageSchema = {
    type: "object",
    properties: {
      message: { type: "string", description: "What to say, as plain text." },
      urgent: {
        type: "boolean",
        description: `Speak even during quiet hours (${config.quietHours}). Use only when it can't wait.`,
        default: false,
      },
    },
    required: ["message"],
  };

  const mcpTools = [
    {
      name: "speak",
      description:
        "Say a message out loud on the user's Echo speaker. Use for status updates, finished tasks, or when you need the user's attention.",
      inputSchema: messageSchema,
    },
    {
      name: "announce",
      description:
        "Like speak, but plays Alexa's announcement chime first. Use for things the user should notice right away.",
      inputSchema: messageSchema,
    },
    ...(notionTasks.isConfigured()
      ? [
          {
            name: "list_tasks",
            description: "List open tasks from the user's Notion Tasks database.",
            inputSchema: {
              type: "object",
              properties: {
                includeDone: { type: "boolean", default: false },
              },
            },
          },
          {
            name: "add_task",
            description:
              "Add a new task to the user's Notion Tasks database. Use priority 'High' for urgent items.",
            inputSchema: {
              type: "object",
              properties: {
                title: { type: "string", description: "Short task title." },
                priority: { type: "string", enum: ["High", "Medium", "Low"] },
                dueDate: { type: "string", description: "Optional due date (YYYY-MM-DD)." },
                description: { type: "string", description: "Optional extra details." },
              },
              required: ["title"],
            },
          },
          {
            name: "complete_task",
            description: "Mark a Notion task as Done by its page ID.",
            inputSchema: {
              type: "object",
              properties: {
                id: { type: "string", description: "Notion page ID from list_tasks." },
              },
              required: ["id"],
            },
          },
        ]
      : []),
  ];

  async function sendNotify(
    mode: NotifyMode,
    message: string,
    urgent: boolean,
    source: "http" | "mcp",
    device?: string,
  ): Promise<NotifyResponse> {
    const targetDevice = (device || config.alexaDevice).trim();
    if (!urgent && isInQuietHours(config.quietHours)) {
      const reason = `quiet hours (${config.quietHours}); set urgent to override`;
      console.log(`[notify] skipped (quiet hours) ${mode}: ${message}`);
      alexa.recordNotification({
        mode,
        device: targetDevice,
        message,
        urgent,
        status: "skipped",
        reason,
        source,
      });
      return { status: "skipped", reason };
    }

    try {
      await alexa.notify(mode, message, targetDevice);
      alexa.recordNotification({
        mode,
        device: targetDevice,
        message,
        urgent,
        status: "sent",
        source,
      });
      console.log(`[notify] sent ${mode}${urgent ? " (urgent)" : ""}: ${message}`);
      return { status: "sent" };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      alexa.recordNotification({
        mode,
        device: targetDevice,
        message,
        urgent,
        status: "error",
        reason,
        source,
      });
      throw err;
    }
  }

  async function handleNotifyHttp(mode: NotifyMode, body: unknown) {
    const req = (body ?? {}) as Partial<NotifyRequest>;
    const message = String(req.message ?? "").trim();
    if (!message) {
      return { status: 400 as const, body: { error: "message is required" } };
    }
    try {
      const outcome = await sendNotify(mode, message, Boolean(req.urgent), "http", req.device);
      return { status: 200 as const, body: outcome };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.error(`[notify] ${mode} failed: ${detail}`);
      return { status: 502 as const, body: { error: detail } };
    }
  }

  app.post("/speak", async (c) => {
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return c.json({ error: "body must be JSON" }, 400);
    }
    const res = await handleNotifyHttp("speak", body);
    return c.json(res.body, res.status);
  });

  app.post("/announce", async (c) => {
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return c.json({ error: "body must be JSON" }, 400);
    }
    const res = await handleNotifyHttp("announce", body);
    return c.json(res.body, res.status);
  });

  app.get("/mcp", (c) => c.json({ error: "use POST" }, 405));

  async function handleRpc(payload: JsonRpcRequest): Promise<unknown | null> {
    const { method, id, params } = payload;
    if (id === undefined || id === null) {
      return null;
    }

    if (method === "initialize") {
      const requested = typeof params?.protocolVersion === "string"
        ? params.protocolVersion
        : MCP_PROTOCOL_VERSION;
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: requested,
          capabilities: { tools: {} },
          serverInfo: { name: "homelab-hub", version: "0.1.0" },
        },
      };
    }

    if (method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }

    if (method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: mcpTools } };
    }

    if (method === "tools/call") {
      const name = params?.name;
      const args = (params?.arguments ?? {}) as Record<string, unknown>;

      if (name === "list_tasks") {
        const res = await notionTasks.listTasks({
          view: "all",
          includeDone: Boolean(args.includeDone),
        });
        if (!res.online) {
          return {
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: res.error || "Notion unavailable" }], isError: true },
          };
        }
        return {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(res.tasks) }] },
        };
      }

      if (name === "add_task") {
        const title = String(args.title ?? "").trim();
        if (!title) {
          return {
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: "title is required" }], isError: true },
          };
        }
        const prio =
          args.priority === "High" || args.priority === "Medium" || args.priority === "Low"
            ? (args.priority as TaskPriority)
            : undefined;
        try {
          const task = await notionTasks.createTask({
            title,
            priority: prio,
            dueDate: typeof args.dueDate === "string" ? args.dueDate : undefined,
            description: typeof args.description === "string" ? args.description : undefined,
          });
          return {
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: JSON.stringify(task) }] },
          };
        } catch (err) {
          const detail = err instanceof Error ? err.message : String(err);
          return {
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: detail }], isError: true },
          };
        }
      }

      if (name === "complete_task") {
        const taskId = String(args.id ?? "").trim();
        if (!taskId) {
          return {
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: "id is required" }], isError: true },
          };
        }
        try {
          const task = await notionTasks.updateTask(taskId, { status: "Done" });
          return {
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: JSON.stringify(task) }] },
          };
        } catch (err) {
          const detail = err instanceof Error ? err.message : String(err);
          return {
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: detail }], isError: true },
          };
        }
      }

      if (name !== "speak" && name !== "announce") {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: `Unknown tool: ${String(name)}` },
        };
      }
      const message = String(args.message ?? "").trim();
      if (!message) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: "message is required" }],
            isError: true,
          },
        };
      }
      try {
        const outcome = await sendNotify(name, message, Boolean(args.urgent), "mcp");
        const text =
          outcome.status === "sent" ? "Sent." : `Not sent: ${outcome.reason}.`;
        return {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text }] },
        };
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        return {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: detail }], isError: true },
        };
      }
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${String(method)}` },
    };
  }

  app.post("/mcp", async (c) => {
    const payload = await c.req.json().catch(() => null);
    if (!payload) {
      return c.json({ error: "body must be JSON" }, 400);
    }

    if (Array.isArray(payload)) {
      const responses = (
        await Promise.all(payload.map((item) => handleRpc(item as JsonRpcRequest)))
      ).filter((r) => r !== null);
      if (responses.length === 0) return c.body(null, 202);
      return c.json(responses, 200);
    }

    const response = await handleRpc(payload as JsonRpcRequest);
    if (response === null) return c.body(null, 202);
    return c.json(response, 200);
  });

  return app;
}
