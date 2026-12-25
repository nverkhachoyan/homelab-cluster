import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { createApp } from "./app.js";
import { parseConfig } from "./config.js";
import { EventBus } from "./events.js";
import { Notifier } from "./notifier.js";
import { definePlugin, type Plugin } from "./plugin.js";
import { PluginHost } from "./plugin-host.js";
import { createMemoryStore } from "./store.js";
import type { HubStatus, NotifyRequest } from "./types.js";

const greeter = definePlugin({
  settings: z.strictObject({ name: z.string() }),
  setup: ({ settings, notify }) => ({
    routes(app) {
      app.get("/hello", (c) => c.json({ hello: settings.name }));
      app.get("/fail", () => {
        throw new Error("device unreachable");
      });
      app.post("/say", async (c) => c.json(await notify({ mode: "speak", message: "hi" })));
    },
    alerts: () => ["Low battery"],
    pill: () => ({ text: "Greeter", tone: "ok" }),
  }),
});

const speaker = definePlugin({
  settings: z.object({}),
  setup: () => ({ speaker: { defaultDevice: "Kitchen", speak: async () => {} } }),
});

const needsMqtt = definePlugin({
  settings: z.object({}),
  setup({ mqtt }) {
    mqtt.subscribe("a", () => {});
    return {};
  },
});

const PLUGINS: Record<string, Plugin> = {
  greeter: greeter as Plugin,
  speaker: speaker as Plugin,
  "needs-mqtt": needsMqtt as Plugin,
};

async function setup(plugins: Record<string, unknown>) {
  const { hub: config } = parseConfig("apiToken: secret");
  const notifier = new Notifier("");
  const host = new PluginHost(
    {
      events: new EventBus(),
      mqtt: null,
      store: () => createMemoryStore(),
      notify: (request: NotifyRequest & { source: string }) => notifier.send(request),
      inQuietHours: () => false,
    },
    async (id) => PLUGINS[id],
  );
  await host.loadAll(plugins);
  notifier.speaker = host.plugins.find(({ parts }) => parts.speaker)?.parts.speaker;
  const app = createApp({
    config,
    host,
    notifier,
    isMqttConnected: () => null,
    webDir: "/nonexistent",
  });
  const request = (path: string, init: RequestInit = {}) =>
    app.request(path, { ...init, headers: { authorization: "Bearer secret" } });
  return { app, host, notifier, request };
}

test("serves a plugin's routes, alerts and status under its own path", async () => {
  const { app, request } = await setup({ greeter: { name: "Sam" } });
  assert.equal((await app.request("/api/plugins/greeter/hello")).status, 401);
  assert.deepEqual(await (await request("/api/plugins/greeter/hello")).json(), { hello: "Sam" });
  const status = (await (await request("/api/status")).json()) as HubStatus;
  assert.deepEqual(status.plugins, [{ id: "greeter", pill: { text: "Greeter", tone: "ok" } }]);
  assert.deepEqual(status.alerts, [{ plugin: "greeter", message: "Low battery" }]);
});

test("one broken plugin does not affect the others", async () => {
  const { request } = await setup({ greeter: {}, "needs-mqtt": null, speaker: null });
  const status = (await (await request("/api/status")).json()) as HubStatus;
  const errors = status.plugins.map(({ error }) => error);
  assert.match(errors[0] ?? "", /Invalid settings.*name/s);
  assert.match(errors[1] ?? "", /mqtt section/);
  assert.equal(errors[2], undefined);
  assert.equal((await request("/api/plugins/greeter/hello")).status, 404);
});

test("turns plugin failures into JSON errors", async () => {
  const { request } = await setup({ greeter: { name: "Sam" } });
  const response = await request("/api/plugins/greeter/fail");
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "device unreachable" });
});

test("sends a plugin's notifications to the plugin that can speak", async () => {
  const { request, notifier } = await setup({ greeter: { name: "Sam" }, speaker: {} });
  assert.equal((await request("/api/plugins/greeter/say", { method: "POST" })).status, 200);
  const [entry] = notifier.getLog();
  assert.deepEqual([entry.source, entry.device, entry.status], ["greeter", "Kitchen", "sent"]);
});

test("validates messages sent over HTTP", async () => {
  const { request, notifier } = await setup({ speaker: {} });
  const speak = async (body: unknown) =>
    (await request("/speak", { method: "POST", body: JSON.stringify(body) })).status;
  assert.equal(await speak({ message: "hello" }), 200);
  assert.equal(await speak({ message: " " }), 400);
  assert.equal(await speak(null), 400);
  assert.equal(notifier.getLog().length, 1);
});
