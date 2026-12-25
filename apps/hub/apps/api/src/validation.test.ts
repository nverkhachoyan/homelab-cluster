import assert from "node:assert/strict";
import { test } from "node:test";
import { ValidationError, parseDiffuserCommand, parseThermostatRequest } from "./validation.js";

test("accepts valid thermostat requests", () => {
  assert.deepEqual(parseThermostatRequest({ mode: "heat", targetTempF: 70 }), {
    mode: "heat",
    targetTempF: 70,
  });
});

test("rejects thermostat requests that would previously have switched HVAC off", () => {
  for (const body of [{ mode: "warm" }, { mode: null }, { targetTempF: "70" }, {}, null, []]) {
    assert.throws(() => parseThermostatRequest(body), ValidationError);
  }
});

test("rejects malformed diffuser commands", () => {
  assert.deepEqual(parseDiffuserCommand({ action: "burst", durationSeconds: 60 }), {
    action: "burst",
    durationSeconds: 60,
  });
  assert.throws(() => parseDiffuserCommand({ action: "explode" }), ValidationError);
  assert.throws(
    () => parseDiffuserCommand({ action: "burst", durationSeconds: "60" }),
    ValidationError,
  );
});
