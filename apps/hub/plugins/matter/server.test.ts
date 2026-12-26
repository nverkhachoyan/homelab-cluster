import assert from "node:assert/strict";
import { test } from "node:test";
import { commandSchema, scheduleSchema } from "./server.js";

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

test("accepts only 24-hour times in a schedule", () => {
  for (const [at, valid] of [
    ["19:00", true],
    ["7PM", false],
    ["24:00", false],
    ["9:00", false],
  ] as const) {
    assert.equal(scheduleSchema.safeParse([{ at, closedPercent: 40 }]).success, valid);
  }
});
