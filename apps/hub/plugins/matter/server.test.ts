import assert from "node:assert/strict";
import { test } from "node:test";
import { commandSchema, scheduleSchema } from "./server.js";

test("accepts only complete, in-range commands", () => {
  const position = { action: "position", openPercent: 40 };
  assert.deepEqual(commandSchema.parse(position), position);
  assert.deepEqual(commandSchema.parse({ action: "stop" }), { action: "stop" });
  for (const body of [
    { action: "position" },
    { action: "position", openPercent: 101 },
    { action: "position", openPercent: "40" },
    { action: "tilt" },
    {},
    null,
  ]) {
    assert.equal(commandSchema.safeParse(body).success, false);
  }
});

test("accepts only 24-hour times in a schedule, each used once", () => {
  for (const [times, valid] of [
    [["11:00", "19:00"], true],
    [[], true],
    [["19:00", "19:00"], false],
    [["7PM"], false],
    [["24:00"], false],
    [["9:00"], false],
    [[""], false],
  ] as const) {
    const schedule = { enabled: true, moves: times.map((at) => ({ at, openPercent: 40 })) };
    assert.equal(scheduleSchema.safeParse(schedule).success, valid);
  }
});
