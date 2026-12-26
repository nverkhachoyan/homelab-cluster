import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Blinds } from "./blinds.js";
import type { MatterClient, MatterCommand } from "./matter-client.js";

const silentLog = { info() {}, warn() {}, error() {} };

function setup() {
  const attributes: Record<string, unknown> = {
    "1/258/10": 0,
    "1/258/11": 2900,
    "1/258/14": 2900,
    "1/47/12": 180,
  };
  const sent: MatterCommand[] = [];
  const reads: string[][] = [];
  const failures: Array<string | Promise<string>> = [];
  const nextFailure = async () => {
    const failure = await failures.shift();
    if (failure) throw new Error(failure);
  };
  const client: MatterClient = {
    async read(_nodeId, paths) {
      reads.push(paths);
      await nextFailure();
      return Object.fromEntries(paths.map((path) => [path, attributes[path]]));
    },
    async invoke(command) {
      sent.push(command);
      await nextFailure();
    },
  };
  const blinds = new Blinds({
    name: "Bedroom",
    nodeId: 1,
    endpoint: 1,
    client,
    log: silentLog,
    followIntervalMs: 1,
  });
  return { blinds, attributes, sent, reads, failures };
}

test("reads the position and battery in percent, retrying lost messages", async () => {
  const { blinds, failures } = setup();
  failures.push("lost", "lost");
  await blinds.refresh();
  const { online, closedPercent, batteryPercent, moving } = blinds.getStatus();
  assert.deepEqual([online, closedPercent, batteryPercent, moving], [true, 29, 90, false]);
});

test("keeps the last position when the blinds stop answering", async () => {
  const { blinds, failures } = setup();
  await blinds.refresh();
  failures.push("lost", "lost", "lost");
  await blinds.refresh();
  const { online, closedPercent, error } = blinds.getStatus();
  assert.deepEqual([online, closedPercent, error], [false, 29, "lost"]);
});

test("moves to a position and follows the blinds until they arrive", async () => {
  const { blinds, attributes, sent } = setup();
  attributes["1/258/11"] = 4000;
  const status = await blinds.control({ action: "position", closedPercent: 40 });
  assert.equal(status.moving, true);
  assert.deepEqual(
    [sent[0].name, sent[0].payload],
    ["GoToLiftPercentage", { liftPercent100thsValue: 4000 }],
  );
  await delay(20);
  assert.equal(blinds.getStatus().moving, true);
  attributes["1/258/14"] = 4000;
  await delay(20);
  const { moving, closedPercent } = blinds.getStatus();
  assert.deepEqual([moving, closedPercent], [false, 40]);
});

test("never repeats a lost move after stop was pressed", async () => {
  const { blinds, sent, failures } = setup();
  const lostMove = Promise.withResolvers<string>();
  failures.push(lostMove.promise);
  const move = blinds.control({ action: "close" });
  await blinds.control({ action: "stop" });
  lostMove.resolve("lost");
  await move;
  assert.deepEqual(
    sent.map(({ name }) => name),
    ["DownOrClose", "StopMotion"],
  );
  blinds.stop();
});

test("loads the blinds' details piece by piece when the server does not know them", async () => {
  const { blinds, sent, reads, failures } = setup();
  failures.push("Endpoint 1 does not exist");
  await blinds.control({ action: "open" });
  blinds.stop();
  assert.equal(sent.length, 2);
  assert.ok(reads.length > 1 && reads.every((paths) => paths.length === 1));
});

test("reports a move that never got through", async () => {
  const { blinds, sent, failures } = setup();
  failures.push("lost", "lost", "lost");
  await assert.rejects(blinds.control({ action: "open" }), /lost/);
  assert.equal(sent.length, 3);
});

test("warns about a low battery", async () => {
  const { blinds, attributes } = setup();
  await blinds.refresh();
  assert.deepEqual(blinds.getAlerts(), []);
  attributes["1/47/12"] = 24;
  await blinds.refresh();
  assert.deepEqual(blinds.getAlerts(), ["Bedroom: the battery is at 12%."]);
});
