import mqtt from "mqtt";
import type { DiffuserAction, DiffuserCommandRequest, DiffuserStatus } from "@hub/shared";
import { FileBurstStore } from "./burst-store.js";
import { BurstController, clampBurstSeconds } from "./burst.js";
import { config } from "./config.js";
import type { VangoghState } from "./protocol.js";
import { VangoghBleClient } from "./vangogh.js";

const ACTIONS: readonly DiffuserAction[] = ["on", "off", "burst", "refresh"];
const SHUTDOWN_OFF_TIMEOUT_MS = 20_000;

const ble = new VangoghBleClient(config.diffuserMac);

let state: Omit<DiffuserStatus, "bridgeOnline" | "burstActive" | "burstEndsAt"> = {
  online: false,
  name: "Vangogh 2.0",
  mac: config.diffuserMac,
  power: null,
  fan: null,
  oilPercent: null,
  bridgeHost: config.bridgeHost,
};

const burst = new BurstController({
  setPower: async (on) => recordReading({ ...(await ble.setPower(on)), power: on }),
  store: new FileBurstStore(config.burstStateFile),
  onAutoOff: (error) => {
    if (error) {
      console.error(`[ble-bridge] burst auto-off failed, will retry: ${error.message}`);
      recordFailure(`Burst auto-off failed, retrying: ${error.message}`);
    } else {
      console.log("[ble-bridge] burst finished, diffuser is off");
    }
    publishState();
  },
});

const client = mqtt.connect(config.mqttUrl, {
  clientId: `ble-bridge-${config.bridgeHost}`,
  username: config.mqttUsername || undefined,
  password: config.mqttPassword || undefined,
  reconnectPeriod: 5000,
  keepalive: 20,
  will: { topic: config.availabilityTopic, payload: Buffer.from("offline"), retain: true, qos: 1 },
});

function recordReading(reading: VangoghState): void {
  state = {
    ...state,
    online: true,
    name: reading.name || state.name,
    power: reading.power ?? state.power,
    fan: reading.fan ?? state.fan,
    oilPercent: reading.oilPercent ?? state.oilPercent,
    pcbaVersion: reading.pcbaVersion ?? state.pcbaVersion,
    firmwareVersion: reading.firmwareVersion ?? state.firmwareVersion,
    updatedAt: new Date().toISOString(),
    error: undefined,
  };
}

function recordFailure(error: string): void {
  state = { ...state, online: false, error, updatedAt: new Date().toISOString() };
}

function publishState(): void {
  const payload = { ...state, ...burst.getStatus() };
  client.publish(config.stateTopic, JSON.stringify(payload), { retain: true, qos: 1 });
}

async function readStatus(): Promise<void> {
  recordReading(await ble.queryStatus());
  console.log(`[ble-bridge] status: power=${state.power} oil=${state.oilPercent}%`);
}

async function refreshStatus(): Promise<void> {
  try {
    await readStatus();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[ble-bridge] status query failed: ${message}`);
    recordFailure(message);
  }
  publishState();
}

function execute(command: DiffuserCommandRequest): Promise<void> {
  switch (command.action) {
    case "refresh":
      return readStatus();
    case "burst":
      return burst.start(clampBurstSeconds(command.durationSeconds, config.defaultBurstSeconds));
    case "on":
    case "off":
      return burst.setContinuousPower(command.action === "on");
  }
}

async function handleCommand(command: DiffuserCommandRequest): Promise<void> {
  console.log("[ble-bridge] command:", command);
  const { id = "", action } = command;
  try {
    await execute(command);
    state.lastCommand = { id, action, ok: true };
    console.log(`[ble-bridge] ${action} confirmed`);
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.error(`[ble-bridge] ${action} failed: ${error}`);
    recordFailure(error);
    state.lastCommand = { id, action, ok: false, error };
  }
  publishState();
}

function parseCommand(payload: Buffer): DiffuserCommandRequest | null {
  try {
    const parsed = JSON.parse(payload.toString("utf8")) as DiffuserCommandRequest | null;
    return parsed && ACTIONS.includes(parsed.action) ? parsed : null;
  } catch {
    return null;
  }
}

client.on("connect", () => {
  console.log(`[ble-bridge] connected to ${config.mqttUrl} as ${config.bridgeHost}`);
  client.subscribe(config.commandTopic, (err) => {
    if (err) {
      console.error("[ble-bridge] subscribe failed:", err.message);
      return;
    }
    client.publish(config.availabilityTopic, "online", { retain: true, qos: 1 });
  });
  void refreshStatus();
});

client.on("error", (err) => {
  console.error("[ble-bridge] mqtt error:", err.message);
});

client.on("message", (topic, payload) => {
  if (topic !== config.commandTopic) return;
  const command = parseCommand(payload);
  if (!command) {
    console.warn("[ble-bridge] ignored an invalid command");
    return;
  }
  void handleCommand(command);
});

burst.resume();

const pollTimer = setInterval(() => {
  if (!burst.getStatus().burstActive) void refreshStatus();
}, config.pollIntervalMs);

async function shutdown(signal: string): Promise<void> {
  console.log(`[ble-bridge] received ${signal}, shutting down`);
  clearInterval(pollTimer);
  setTimeout(() => process.exit(0), SHUTDOWN_OFF_TIMEOUT_MS).unref();
  await burst.stop().catch((err: unknown) => {
    console.error("[ble-bridge] could not turn off the diffuser, will retry on next start:", err);
  });
  publishState();
  client.publish(config.availabilityTopic, "offline", { retain: true, qos: 1 });
  ble.destroy();
  client.end(false, {}, () => process.exit(0));
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
