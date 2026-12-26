import assert from "node:assert/strict";
import { test } from "node:test";
import { commandSchema } from "./server.js";

test("accepts only complete, in-range commands", () => {
  const position = { action: "position", closedPercent: 40 };
  assert.deepEqual(commandSchema.parse(position), position);
  assert.deepEqual(commandSchema.parse({ action: "stop" }), { action: "stop" });
  for (const body of [
    { action: "position" },
    { action: "position", closedPercent: 101 },
    { action: "position", closedPercent: "40" },
    { action: "tilt" },
    {},
    null,
  ]) {
    assert.equal(commandSchema.safeParse(body).success, false);
  }
});
