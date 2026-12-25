import assert from "node:assert/strict";
import { test } from "node:test";
import { controlSchema } from "./server.js";

test("rejects requests that could switch heating or cooling off by accident", () => {
  assert.deepEqual(controlSchema.parse({ mode: "heat", targetTempF: 70 }), {
    mode: "heat",
    targetTempF: 70,
  });
  for (const body of [{ mode: "warm" }, { mode: null }, { targetTempF: "70" }, {}, null, []]) {
    assert.equal(controlSchema.safeParse(body).success, false);
  }
});
