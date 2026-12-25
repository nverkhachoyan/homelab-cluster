import assert from "node:assert/strict";
import { test } from "node:test";
import { smarthomeActionSchema } from "./server.js";

test("accepts only complete, known light settings", () => {
  assert.deepEqual(
    smarthomeActionSchema.parse({ entityId: "a", action: "setColor", color: "blue" }),
    {
      entityId: "a",
      action: "setColor",
      color: "blue",
    },
  );
  for (const body of [
    { action: "turnOn" },
    { entityId: "a", action: "explode" },
    { entityId: "a", action: "setColor", color: "mud" },
    { entityId: "a", action: "setColorTemperature" },
    { entityId: "a", action: "setBrightness", brightness: 0 },
    { entityId: "a", action: "setBrightness" },
  ]) {
    assert.throws(() => smarthomeActionSchema.parse(body));
  }
});
