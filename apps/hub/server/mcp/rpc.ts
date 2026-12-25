import { errorMessage } from "../errors.js";

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run(args: Record<string, unknown>): Promise<string>;
}

const PROTOCOL_VERSION = "2025-06-18";
const INVALID_PARAMS = -32602;
const METHOD_NOT_FOUND = -32601;

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function toolResult(text: string, isError = false) {
  return { content: [{ type: "text", text }], ...(isError ? { isError } : {}) };
}

export function createRpcHandler(tools: McpTool[]) {
  const toolList = tools.map(({ run: _run, ...definition }) => definition);

  return async function handleRpc(request: JsonRpcRequest | null): Promise<unknown> {
    const { method, id, params } = request ?? {};
    if (id === undefined || id === null) return null;

    const succeed = (result: unknown) => ({ jsonrpc: "2.0", id, result });
    const fail = (code: number, message: string) => ({
      jsonrpc: "2.0",
      id,
      error: { code, message },
    });

    switch (method) {
      case "initialize":
        return succeed({
          protocolVersion:
            typeof params?.protocolVersion === "string" ? params.protocolVersion : PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: "homelab-hub", version: "0.1.0" },
        });
      case "ping":
        return succeed({});
      case "tools/list":
        return succeed({ tools: toolList });
      case "tools/call": {
        const tool = tools.find((t) => t.name === params?.name);
        if (!tool) return fail(INVALID_PARAMS, `Unknown tool: ${String(params?.name)}`);
        try {
          return succeed(
            toolResult(await tool.run((params?.arguments ?? {}) as Record<string, unknown>)),
          );
        } catch (err) {
          return succeed(toolResult(errorMessage(err), true));
        }
      }
      default:
        return fail(METHOD_NOT_FOUND, `Method not found: ${String(method)}`);
    }
  };
}
