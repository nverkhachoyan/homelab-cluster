import assert from "node:assert/strict";
import { test } from "node:test";
import { createRpcHandler } from "./rpc.js";

const handle = createRpcHandler([
  { name: "echo", description: "", inputSchema: {}, run: async (args) => String(args.text) },
  {
    name: "broken",
    description: "",
    inputSchema: {},
    run: async () => {
      throw new Error("nope");
    },
  },
]);

const call = (name: string) =>
  handle({ id: 1, method: "tools/call", params: { name, arguments: { text: "hi" } } });

test("runs tools and reports tool failures as results", async () => {
  assert.deepEqual(await call("echo"), {
    jsonrpc: "2.0",
    id: 1,
    result: { content: [{ type: "text", text: "hi" }] },
  });
  assert.deepEqual(await call("broken"), {
    jsonrpc: "2.0",
    id: 1,
    result: { content: [{ type: "text", text: "nope" }], isError: true },
  });
});

test("rejects unknown tools and methods, and ignores notifications", async () => {
  assert.equal(((await call("missing")) as { error: { code: number } }).error.code, -32602);
  const unknown = (await handle({ id: 2, method: "nope" })) as { error: { code: number } };
  assert.equal(unknown.error.code, -32601);
  assert.equal(await handle({ method: "notifications/initialized" }), null);
  assert.equal(await handle(null), null);
});

test("tool listings do not expose handlers", async () => {
  const listing = (await handle({ id: 3, method: "tools/list" })) as {
    result: { tools: Array<Record<string, unknown>> };
  };
  assert.deepEqual(Object.keys(listing.result.tools[0]), ["name", "description", "inputSchema"]);
});
