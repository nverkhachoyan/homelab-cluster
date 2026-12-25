import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { EventBus } from "./events.js";
import { MqttConnection } from "./mqtt.js";
import { Notifier } from "./notifier.js";
import { PluginHost } from "./plugin-host.js";
import { isInQuietHours } from "./quiet-hours.js";
import { createFileStore } from "./store.js";

const { hub: config, plugins } = loadConfig(process.env.HUB_CONFIG ?? "hub.yaml");
const mqtt = config.mqtt ? new MqttConnection(config.mqtt) : null;
const notifier = new Notifier(config.quietHours);

const host = new PluginHost({
  events: new EventBus(),
  mqtt,
  store: (name) => createFileStore(path.join(config.dataDir, `${name}.json`)),
  notify: (request) => notifier.send(request),
  inQuietHours: () => isInQuietHours(config.quietHours),
});
await host.loadAll(plugins);
notifier.speaker = host.plugins.find(({ parts }) => parts.speaker)?.parts.speaker;

const app = createApp({
  config,
  host,
  notifier,
  isMqttConnected: () => mqtt?.connected ?? null,
  webDir: fileURLToPath(new URL("../web", import.meta.url)),
});

mqtt?.start();
host.start();

const server = serve({ fetch: app.fetch, port: config.port }, ({ port }) => {
  console.log(`[hub] listening on :${port}`);
});

function shutdown(signal: string) {
  console.log(`[hub] received ${signal}, shutting down`);
  host.stop();
  mqtt?.stop();
  server.close(() => process.exit(0));
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
