import assert from "node:assert/strict";
import { test } from "node:test";
import { Light } from "./lights.js";
import type { MatterClient, MatterCommand } from "./matter-client.js";

const silentLog = { info() {}, warn() {}, error() {} };

function setup(changes: Record<string, unknown> = {}) {
  const attributes: Record<string, unknown> = {
    "1/6/0": true,
    "1/8/0": 51,
    "1/768/0": 169,
    "1/768/1": 254,
    "1/768/7": 250,
    "1/768/8": 0,
    "1/768/16395": 153,
    "1/768/16396": 370,
    ...changes,
  };
  const sent: MatterCommand[] = [];
  const client: MatterClient = {
    read: async (_nodeId, paths) =>
      Object.fromEntries(paths.map((path) => [path, attributes[path]])),
    invoke: async (command) => void sent.push(command),
  };
  const light = new Light({ name: "Bed", nodeId: 2, endpoint: 1, client, log: silentLog });
  return { light, client, attributes, sent };
}

test("reads a color", async () => {
  const { light } = setup();
  await light.refresh();
  const { online, on, brightness, hue, kelvin, kelvinRange } = light.getStatus();
  assert.deepEqual([online, on, brightness, hue, kelvin], [true, true, 20, 240, null]);
  assert.deepEqual(kelvinRange, { min: 2703, max: 6536 });
});

test("reads a white tone", async () => {
  const { light } = setup({ "1/768/8": 2 });
  await light.refresh();
  const { hue, kelvin } = light.getStatus();
  assert.deepEqual([hue, kelvin], [null, 4000]);
});

test("offers no color or brightness for a plain light", async () => {
  const { light, attributes } = setup();
  for (const path of Object.keys(attributes)) if (path !== "1/6/0") delete attributes[path];
  await light.refresh();
  const { on, brightness, hasColor, kelvinRange } = light.getStatus();
  assert.deepEqual([on, brightness, hasColor, kelvinRange], [true, null, false, null]);
});

test("translates commands, turning the light on before changing its color", async () => {
  const { light, sent } = setup();
  await light.control({ action: "brightness", brightness: 100 });
  await light.control({ action: "color", hue: 240 });
  await light.control({ action: "white", kelvin: 4000 });
  assert.deepEqual(
    sent.map(({ name }) => name),
    ["MoveToLevelWithOnOff", "On", "MoveToHueAndSaturation", "On", "MoveToColorTemperature"],
  );
  assert.equal(sent[0].payload?.level, 254);
  assert.equal(sent[2].payload?.hue, 169);
  assert.equal(sent[4].payload?.colorTemperatureMireds, 250);
});

test("reports the new state after a command", async () => {
  const { light, client, attributes } = setup();
  client.invoke = async () => void (attributes["1/6/0"] = false);
  assert.equal((await light.control({ action: "off" })).on, false);
});

test("ignores a reading that a command has overtaken", async () => {
  const { light, client, attributes } = setup();
  const read = client.read;
  const slowRead = Promise.withResolvers<Record<string, unknown>>();
  client.read = () => slowRead.promise;
  const refresh = light.refresh();
  client.read = read;
  attributes["1/8/0"] = 254;
  await light.control({ action: "brightness", brightness: 100 });
  slowRead.resolve({ "1/6/0": true, "1/8/0": 51 });
  await refresh;
  assert.equal(light.getStatus().brightness, 100);
});

test("keeps the last state when the light stops answering", async () => {
  const { light, client } = setup();
  await light.refresh();
  client.read = async () => {
    throw new Error("lost");
  };
  await light.refresh();
  const { online, brightness, error } = light.getStatus();
  assert.deepEqual([online, brightness, error], [false, 20, "lost"]);
});
