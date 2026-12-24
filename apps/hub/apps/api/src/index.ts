import crypto from "node:crypto";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { AlexaService } from "./alexa.js";
import { loadConfig } from "./config.js";
import { MqttBridge } from "./mqtt.js";
import { createApiRoutes } from "./routes/api.js";
import { createNotifyRoutes } from "./routes/notify.js";

const config = loadConfig();
const startedAtMs = Date.now();

const alexa = new AlexaService(config);
const mqttBridge = new MqttBridge(config, alexa);

alexa.start();
mqttBridge.start();

function tokenMatches(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const app = new Hono();

app.get("/healthz", (c) => c.json({ status: "ok" }));

// Require bearer auth for everything except /healthz.
app.use("*", async (c, next) => {
  if (c.req.path === "/healthz") {
    return next();
  }
  const header = c.req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token || !tokenMatches(token, config.apiToken)) {
    console.warn(`[http] rejected unauthenticated ${c.req.method} ${c.req.path}`);
    return c.json({ error: "unauthorized" }, 401);
  }
  return next();
});

app.route("/", createNotifyRoutes(config, alexa));
app.route("/api", createApiRoutes(config, alexa, mqttBridge, startedAtMs));

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(
    `[hub] listening on :${info.port}, device="${config.alexaDevice}", quiet_hours=${config.quietHours || "off"}`,
  );
});

function shutdown(signal: string) {
  console.log(`[hub] received ${signal}, shutting down`);
  mqttBridge.stop();
  alexa.stop();
  server.close(() => process.exit(0));
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
