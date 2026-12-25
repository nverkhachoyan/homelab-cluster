import os from "node:os";
import path from "node:path";

const env = process.env;

function required(name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Environment variable ${name} is not set`);
  return value;
}

export const config = {
  diffuserMac: required("DIFFUSER_MAC").toUpperCase(),
  bridgeHost: os.hostname(),
  mqttUrl: required("MQTT_URL"),
  mqttUsername: env.MQTT_USERNAME ?? "hub",
  mqttPassword: env.MQTT_PASSWORD ?? "",
  stateTopic: env.DIFFUSER_STATE_TOPIC ?? "diffuser/vangogh/state",
  commandTopic: env.DIFFUSER_CMD_TOPIC ?? "diffuser/vangogh/cmd",
  availabilityTopic: env.DIFFUSER_AVAILABILITY_TOPIC ?? "diffuser/vangogh/bridge",
  pollIntervalMs: Number(env.POLL_INTERVAL_MS ?? 10 * 60_000),
  defaultBurstSeconds: Number(env.DEFAULT_BURST_SECONDS ?? 180),
  burstStateFile: path.join(env.STATE_DIRECTORY ?? os.tmpdir(), "vangogh-burst.json"),
};
