import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryStore } from "../../server/sdk.js";
import type { HapClient } from "./hap-client.js";
import { ThermostatHistory } from "./history.js";
import { Thermostat } from "./thermostat.js";

const IDS = { action: 1, mode: 2, currentTemp: 3, targetTemp: 4 };
const TYPES = { action: "F", mode: "33", currentTemp: "11", targetTemp: "35" };

function setup() {
  const values: Record<number, number> = { 1: 0, 2: 1, 3: 22, 4: 22 };
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const started: string[] = [];
  let connections = 0;
  let isReachable = true;

  const client: HapClient = {
    getAccessories: async () => {
      if (!isReachable) throw new Error("unreachable");
      const fields = Object.keys(IDS) as Array<keyof typeof IDS>;
      const characteristics = fields.map((field) => ({ type: TYPES[field], iid: IDS[field] }));
      return { accessories: [{ aid: 1, services: [{ type: "4A", characteristics }] }] };
    },
    getCharacteristics: async (ids) => ({
      characteristics: ids.map((id) => {
        const iid = Number(id.split(".")[1]);
        return { aid: 1, iid, value: values[iid] };
      }),
    }),
    setCharacteristics: async (changes) => {
      for (const [id, value] of Object.entries(changes)) {
        values[Number(id.split(".")[1])] = value as number;
      }
    },
    subscribeCharacteristics: async () => {},
    on: (event, listener) => void listeners.set(event, listener),
    close: () => {},
  };

  const thermostat = new Thermostat({
    name: "Test",
    history: new ThermostatHistory(createMemoryStore(), console),
    log: console,
    createClient: () => {
      connections += 1;
      return client;
    },
    onHvacStarted: (action) => void started.push(action),
  });
  const push = (iid: number, value: number) =>
    listeners.get("event")?.({ characteristics: [{ aid: 1, iid, value }] });
  return {
    thermostat,
    started,
    push,
    getConnections: () => connections,
    setReachable: (value: boolean) => {
      isReachable = value;
    },
  };
}

test("announces heating only when it starts after the first reading", async () => {
  const { thermostat, started, push } = setup();
  await thermostat.refresh();
  assert.equal(thermostat.getStatus().currentTempF, 72);
  assert.deepEqual(started, []);
  push(IDS.action, 1);
  push(IDS.action, 1);
  assert.deepEqual(started, ["heating"]);
  thermostat.stop();
});

test("sends changes and attributes them to the hub", async () => {
  const { thermostat, getConnections } = setup();
  await thermostat.refresh();
  const status = await thermostat.control({ mode: "cool", targetTempF: 75 });
  assert.equal(status.mode, "cool");
  assert.equal(status.targetTempF, 75);
  const sources = thermostat.getHistory(10).map((event) => event.kind !== "action" && event.source);
  assert.deepEqual(sources, ["hub", "hub"]);
  assert.equal(getConnections(), 1);
  thermostat.stop();
});

test("reports an unreachable thermostat and recovers", async () => {
  const { thermostat, setReachable } = setup();
  setReachable(false);
  await thermostat.refresh();
  assert.deepEqual(
    [thermostat.getStatus().online, thermostat.getStatus().error],
    [false, "unreachable"],
  );
  setReachable(true);
  await thermostat.refresh();
  assert.equal(thermostat.getStatus().online, true);
  assert.equal(thermostat.getStatus().error, undefined);
  thermostat.stop();
});
