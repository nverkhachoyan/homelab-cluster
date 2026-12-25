import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import type { DiffuserCommandRequest } from "@hub/shared";
import type { Config } from "./config.js";
import { DiffuserService } from "./diffuser.js";
import type { MqttMessage } from "./mqtt.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hub-diffuser-"));
after(() => fs.rmSync(dir, { recursive: true }));

function setup(name: string) {
  const handlers = new Map<string, (message: MqttMessage) => void>();
  const sent: DiffuserCommandRequest[] = [];
  const config = {
    diffuserMac: "AA",
    quietHours: "",
    scentAutomationFile: path.join(dir, `${name}.json`),
  } as Config;
  const diffuser = new DiffuserService(config, {
    subscribe: (filter, handler) => void handlers.set(filter, handler),
    publish: (_topic, payload) => void sent.push(payload as DiffuserCommandRequest),
  });
  diffuser.start();
  const receive = (topic: string, payload: string) =>
    handlers.get(topic)?.({ topic, payload: Buffer.from(payload), retained: false });
  const setBridge = (value: string) => receive("diffuser/vangogh/bridge", value);
  const setState = (state: unknown) => receive("diffuser/vangogh/state", JSON.stringify(state));
  return { diffuser, sent, setBridge, setState };
}

test("the cooldown starts only after the bridge confirms the burst", async () => {
  const { diffuser, sent, setBridge, setState } = setup("confirmed");
  setBridge("online");
  const trigger = diffuser.handleHvacActivated("heating");
  assert.equal(sent.length, 1);
  assert.equal(diffuser.getAutomation().lastTriggeredAt, null);
  setState({ online: true, lastCommand: { id: sent[0].id, action: "burst", ok: true } });
  await trigger;
  assert.notEqual(diffuser.getAutomation().lastTriggeredAt, null);
  await diffuser.handleHvacActivated("heating");
  assert.equal(sent.length, 1);
});

test("a failed burst does not start the cooldown", async () => {
  const { diffuser, sent, setBridge, setState } = setup("failed");
  setBridge("online");
  const trigger = diffuser.handleHvacActivated("cooling");
  setState({ lastCommand: { id: sent[0].id, action: "burst", ok: false, error: "unreachable" } });
  await trigger;
  assert.equal(diffuser.getAutomation().lastTriggeredAt, null);
});

test("nothing is sent while the bridge is offline", async () => {
  const { diffuser, sent, setBridge, setState } = setup("offline");
  setState({ online: true, power: true });
  assert.equal(diffuser.getStatus().online, false);
  await diffuser.handleHvacActivated("heating");
  assert.throws(() => diffuser.sendCommand({ action: "on" }), /offline/);
  assert.equal(sent.length, 0);
  setBridge("online");
  assert.equal(diffuser.getStatus().online, true);
  setBridge("offline");
  assert.equal(diffuser.getStatus().online, false);
});
