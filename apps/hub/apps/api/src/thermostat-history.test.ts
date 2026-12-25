import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ThermostatHistory, detectEvents, type ThermostatState } from "./thermostat-history.js";

const NOW = Date.parse("2026-06-01T20:00:00Z");
const IDLE: ThermostatState = { mode: "heat", targetTempF: 72, action: "idle", currentTempF: 72 };

test("records nothing when only the room temperature moves", () => {
  assert.deepEqual(detectEvents(IDLE, { ...IDLE, currentTempF: 73 }, [], undefined, NOW), []);
});

test("ignores the first target reading", () => {
  assert.deepEqual(detectEvents({ ...IDLE, targetTempF: null }, IDLE, [], undefined, NOW), []);
});

test("marks a change the hub did not request as external", () => {
  const [event] = detectEvents(IDLE, { ...IDLE, targetTempF: 69 }, [], undefined, NOW);
  assert.equal(event.kind === "target" && event.source, "external");
});

test("attributes a hub mode change and the target it moves to the hub", () => {
  const events = detectEvents(
    IDLE,
    { ...IDLE, mode: "cool", targetTempF: 69 },
    [],
    { mode: "cool", sentAtMs: NOW - 1000 },
    NOW,
  );
  assert.deepEqual(
    events.map((event) => event.kind !== "action" && [event.kind, event.source]),
    [
      ["mode", "hub"],
      ["target", "hub"],
    ],
  );
});

test("does not attribute other values, other settings or late changes to the hub", () => {
  const sourceOf = (next: ThermostatState, sentAtMs: number) => {
    const [event] = detectEvents(IDLE, next, [], { targetTempF: 70, sentAtMs }, NOW);
    return event.kind !== "action" && event.source;
  };
  assert.equal(sourceOf({ ...IDLE, targetTempF: 70 }, NOW - 1000), "hub");
  assert.equal(sourceOf({ ...IDLE, targetTempF: 69 }, NOW - 1000), "external");
  assert.equal(sourceOf({ ...IDLE, mode: "cool" }, NOW - 1000), "external");
  assert.equal(sourceOf({ ...IDLE, targetTempF: 70 }, NOW - 60_000), "external");
});

test("measures how long the system ran", () => {
  const cooling: ThermostatState = { ...IDLE, action: "cooling" };
  const started = detectEvents(IDLE, cooling, [], undefined, NOW);
  const [stopped] = detectEvents(cooling, IDLE, started, undefined, NOW + 137_000);
  assert.equal(stopped.kind === "action" && stopped.ranSeconds, 137);
  const [unknownStart] = detectEvents(cooling, IDLE, [], undefined, NOW);
  assert.equal(unknownStart.kind === "action" && unknownStart.ranSeconds, null);
});

test("keeps events across restarts, newest first", () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "thermostat-")), "history.json");
  const history = new ThermostatHistory(file);
  history.record(IDLE, { ...IDLE, targetTempF: 70 });
  history.record({ ...IDLE, targetTempF: 70 }, { ...IDLE, targetTempF: 71 });
  const targets = new ThermostatHistory(file).list(10).map((event) => event.to);
  assert.deepEqual(targets, [71, 70]);
});
