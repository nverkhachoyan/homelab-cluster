import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryStore, type MqttMessage } from "../../server/sdk.js";
import { Diffuser } from "./diffuser.js";
import { ScentAutomation } from "./scent-automation.js";
import type { DiffuserCommandRequest } from "./types.js";

function setup() {
  const handlers = new Map<string, (message: MqttMessage) => void>();
  const sent: DiffuserCommandRequest[] = [];
  const automation = new ScentAutomation(createMemoryStore());
  const diffuser = new Diffuser({
    name: "Diffuser",
    automation,
    log: console,
    inQuietHours: () => false,
    mqtt: {
      subscribe: (filter, handler) => void handlers.set(filter, handler),
      publish: (_topic, payload) => void sent.push(payload as DiffuserCommandRequest),
    },
  });
  const receive = (topic: string, payload: string) =>
    handlers.get(topic)?.({ topic, payload: Buffer.from(payload), retained: false });
  const setBridge = (value: string) => receive("diffuser/vangogh/bridge", value);
  const setState = (state: unknown) => receive("diffuser/vangogh/state", JSON.stringify(state));
  return { diffuser, automation, sent, setBridge, setState };
}

test("the cooldown starts only after the bridge confirms the burst", async () => {
  const { diffuser, automation, sent, setBridge, setState } = setup();
  setBridge("online");
  const trigger = diffuser.handleHvacStarted("heating");
  assert.equal(sent.length, 1);
  assert.equal(automation.get().lastTriggeredAt, null);
  setState({ online: true, lastCommand: { id: sent[0].id, action: "burst", ok: true } });
  await trigger;
  assert.notEqual(automation.get().lastTriggeredAt, null);
  await diffuser.handleHvacStarted("heating");
  assert.equal(sent.length, 1);
});

test("a failed burst does not start the cooldown", async () => {
  const { diffuser, automation, sent, setBridge, setState } = setup();
  setBridge("online");
  const trigger = diffuser.handleHvacStarted("cooling");
  setState({ lastCommand: { id: sent[0].id, action: "burst", ok: false, error: "unreachable" } });
  await trigger;
  assert.equal(automation.get().lastTriggeredAt, null);
});

test("nothing is sent while the bridge is offline", async () => {
  const { diffuser, sent, setBridge, setState } = setup();
  setState({ online: true, power: true });
  assert.equal(diffuser.getStatus().online, false);
  await diffuser.handleHvacStarted("heating");
  assert.throws(() => diffuser.sendCommand({ action: "on" }), /offline/);
  assert.equal(sent.length, 0);
  setBridge("online");
  assert.equal(diffuser.getStatus().online, true);
  setBridge("offline");
  assert.equal(diffuser.getStatus().online, false);
});

test("reports a missing bridge and low oil", () => {
  const { diffuser, setBridge, setState } = setup();
  setState({ oilPercent: 15 });
  assert.equal(diffuser.getAlerts().length, 2);
  setBridge("online");
  setState({ oilPercent: 16 });
  assert.deepEqual(diffuser.getAlerts(), []);
});
