import os from "node:os";
import mqtt from "mqtt";
import type { DiffuserCommandRequest, DiffuserStatus } from "@hub/shared";
import { VangoghBleClient, type VangoghState } from "./vangogh.js";

const DIFFUSER_MAC = (process.env.DIFFUSER_MAC ?? "E0:24:01:B3:70:12").toUpperCase();
const MQTT_URL = process.env.MQTT_URL ?? "mqtt://192.168.1.21:31883";
const MQTT_USERNAME = process.env.MQTT_USERNAME ?? "hub";
const MQTT_PASSWORD = process.env.MQTT_PASSWORD ?? "";
const STATE_TOPIC = process.env.DIFFUSER_STATE_TOPIC ?? "diffuser/vangogh/state";
const CMD_TOPIC = process.env.DIFFUSER_CMD_TOPIC ?? "diffuser/vangogh/cmd";
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS ?? String(10 * 60 * 1000));
const DEFAULT_BURST_SECONDS = Number(process.env.DEFAULT_BURST_SECONDS ?? "180");

const ble = new VangoghBleClient(DIFFUSER_MAC);
const bridgeHost = os.hostname();

let currentState: DiffuserStatus = {
  online: false,
  name: "Vangogh 2.0",
  mac: DIFFUSER_MAC,
  power: null,
  fan: null,
  oilPercent: null,
  burstActive: false,
  burstEndsAt: null,
  bridgeHost,
};

let burstTimer: ReturnType<typeof setTimeout> | null = null;

function clearBurstTimer(): void {
  if (burstTimer) {
    clearTimeout(burstTimer);
    burstTimer = null;
  }
  currentState.burstActive = false;
  currentState.burstEndsAt = null;
}

function mergeBleState(partial: VangoghState): void {
  currentState = {
    ...currentState,
    online: true,
    name: partial.name || currentState.name,
    power: partial.power !== null ? partial.power : currentState.power,
    fan: partial.fan !== null ? partial.fan : currentState.fan,
    oilPercent: partial.oilPercent !== null ? partial.oilPercent : currentState.oilPercent,
    pcbaVersion: partial.pcbaVersion ?? currentState.pcbaVersion,
    firmwareVersion: partial.firmwareVersion ?? currentState.firmwareVersion,
    bridgeHost,
    updatedAt: new Date().toISOString(),
    error: undefined,
  };
}

const client = mqtt.connect(MQTT_URL, {
  clientId: `ble-bridge-${bridgeHost}`,
  username: MQTT_USERNAME || undefined,
  password: MQTT_PASSWORD || undefined,
  reconnectPeriod: 5000,
});

function publishState(): void {
  client.publish(STATE_TOPIC, JSON.stringify(currentState), { retain: true, qos: 1 });
}

async function refreshStatus(): Promise<void> {
  try {
    const state = await ble.queryStatus();
    mergeBleState(state);
    console.log(
      `[ble-bridge] status: name="${currentState.name}" power=${currentState.power} oil=${currentState.oilPercent}% fw=${currentState.firmwareVersion ?? "?"}`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    currentState = {
      ...currentState,
      online: false,
      error: msg,
      updatedAt: new Date().toISOString(),
    };
    console.error(`[ble-bridge] status query failed: ${msg}`);
  }
  publishState();
}

async function handleCommand(cmd: DiffuserCommandRequest): Promise<void> {
  console.log(`[ble-bridge] command:`, cmd);
  try {
    if (cmd.action === "refresh") {
      await refreshStatus();
      return;
    }

    if (cmd.action === "off") {
      clearBurstTimer();
      const state = await ble.setPower(false);
      mergeBleState({ ...state, power: false });
      publishState();
      return;
    }

    if (cmd.action === "on") {
      clearBurstTimer();
      const state = await ble.setPower(true);
      mergeBleState({ ...state, power: true });
      publishState();
      return;
    }

    if (cmd.action === "burst") {
      const durationSec = Math.max(30, Math.min(1800, Number(cmd.durationSeconds ?? DEFAULT_BURST_SECONDS)));
      clearBurstTimer();
      const state = await ble.setPower(true);
      mergeBleState({ ...state, power: true });
      const endsAt = new Date(Date.now() + durationSec * 1000).toISOString();
      currentState.burstActive = true;
      currentState.burstEndsAt = endsAt;
      publishState();
      console.log(`[ble-bridge] burst started for ${durationSec}s (ends ${endsAt})`);

      burstTimer = setTimeout(() => {
        burstTimer = null;
        void (async () => {
          console.log("[ble-bridge] burst finished — turning diffuser OFF");
          currentState.burstActive = false;
          currentState.burstEndsAt = null;
          try {
            const offState = await ble.setPower(false);
            mergeBleState({ ...offState, power: false });
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            currentState.error = `Burst auto-off failed: ${msg}`;
            console.error(`[ble-bridge] burst auto-off failed: ${msg}`);
          }
          publishState();
        })();
      }, durationSec * 1000);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    currentState = {
      ...currentState,
      online: false,
      error: msg,
      updatedAt: new Date().toISOString(),
    };
    console.error(`[ble-bridge] command ${cmd.action} failed: ${msg}`);
    publishState();
  }
}

client.on("connect", () => {
  console.log(`[ble-bridge] connected to MQTT ${MQTT_URL} as ${bridgeHost} (target ${DIFFUSER_MAC})`);
  client.subscribe(CMD_TOPIC, (err) => {
    if (err) console.error(`[ble-bridge] subscribe failed:`, err.message);
  });
  void refreshStatus();
});

client.on("error", (err) => {
  console.error("[ble-bridge] mqtt error:", err.message);
});

client.on("message", (topic, payload) => {
  if (topic !== CMD_TOPIC) return;
  try {
    const parsed = JSON.parse(payload.toString("utf8")) as DiffuserCommandRequest;
    if (parsed?.action) {
      void handleCommand(parsed);
    }
  } catch (err) {
    console.warn("[ble-bridge] invalid cmd JSON:", err);
  }
});

const pollHandle = setInterval(() => {
  if (!currentState.burstActive) {
    void refreshStatus();
  }
}, POLL_INTERVAL_MS);

function shutdown(signal: string): void {
  console.log(`[ble-bridge] received ${signal}, shutting down`);
  clearInterval(pollHandle);
  clearBurstTimer();
  client.end(true);
  ble.destroy();
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
