import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ValidationError,
  parseDiffuserCommand,
  parseSmarthomeAction,
  parseThermostatRequest,
} from "./validation.js";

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

test("accepts only complete, known light settings", () => {
  assert.deepEqual(parseSmarthomeAction({ entityId: "a", action: "setColor", color: "blue" }), {
    entityId: "a",
    action: "setColor",
    color: "blue",
  });
  for (const body of [
    { action: "turnOn" },
    { entityId: "a", action: "explode" },
    { entityId: "a", action: "setColor", color: "mud" },
    { entityId: "a", action: "setColorTemperature" },
    { entityId: "a", action: "setBrightness", brightness: 0 },
    { entityId: "a", action: "setBrightness" },
  ]) {
    assert.throws(() => parseSmarthomeAction(body), ValidationError);
  }
});
