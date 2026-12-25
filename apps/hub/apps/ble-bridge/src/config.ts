import os from "node:os";
import path from "node:path";

const env = process.env;

export const config = {
  diffuserMac: (env.DIFFUSER_MAC ?? "E0:24:01:B3:70:12").toUpperCase(),
  bridgeHost: os.hostname(),
  mqttUrl: env.MQTT_URL ?? "mqtt://192.168.1.21:31883",
  mqttUsername: env.MQTT_USERNAME ?? "hub",
  mqttPassword: env.MQTT_PASSWORD ?? "",
  stateTopic: env.DIFFUSER_STATE_TOPIC ?? "diffuser/vangogh/state",
  commandTopic: env.DIFFUSER_CMD_TOPIC ?? "diffuser/vangogh/cmd",
  availabilityTopic: env.DIFFUSER_AVAILABILITY_TOPIC ?? "diffuser/vangogh/bridge",
  pollIntervalMs: Number(env.POLL_INTERVAL_MS ?? 10 * 60_000),
  defaultBurstSeconds: Number(env.DEFAULT_BURST_SECONDS ?? 180),
  burstStateFile: path.join(env.STATE_DIRECTORY ?? os.tmpdir(), "vangogh-burst.json"),
};
