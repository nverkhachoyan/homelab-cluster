import fs from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { AlexaService } from "./alexa.js";
import { createAuthenticator } from "./auth.js";
import { loadConfig } from "./config.js";
import { DiffuserService } from "./diffuser.js";
import { MediaService } from "./media.js";
import { MqttBridge } from "./mqtt.js";
import { NotionTasksService } from "./notion.js";
import { createApiRoutes } from "./routes/api.js";
import { createNotifyRoutes } from "./routes/notify.js";
import { ThermostatService } from "./thermostat.js";

const config = loadConfig();
const startedAtMs = Date.now();

const alexa = new AlexaService(config);
const mqttBridge = new MqttBridge(config, alexa);
const media = new MediaService(config);
const notionTasks = new NotionTasksService(config);
const thermostat = new ThermostatService(config);
const diffuser = new DiffuserService(config, mqttBridge);
const authenticate = createAuthenticator(config);

thermostat.onHvacActivated((action) => {
  diffuser.handleHvacActivated(action);
});

alexa.start();
mqttBridge.start();
diffuser.start();
thermostat.start();

const app = new Hono<{ Variables: { userEmail?: string } }>();

app.get("/healthz", (c) => c.json({ status: "ok" }));

// Require either Bearer NOTIFY_API_TOKEN or a verified Cloudflare Access JWT.
app.use("*", async (c, next) => {
  if (c.req.path === "/healthz") {
    return next();
  }
  const auth = await authenticate(c.req.raw.headers);
  if (!auth.ok) {
    console.warn(`[http] rejected unauthenticated ${c.req.method} ${c.req.path}`);
    return c.json({ error: "unauthorized" }, 401);
  }
  if (auth.email) {
    c.set("userEmail", auth.email);
  }
  return next();
});

app.route("/", createNotifyRoutes(config, alexa, notionTasks));
app.route(
  "/api",
  createApiRoutes(config, alexa, mqttBridge, media, notionTasks, thermostat, diffuser, startedAtMs),
);

// Serve the compiled React web app when present (built into ./public in Docker).
const publicRoot = path.resolve(config.publicDir);
const indexHtmlPath = path.join(publicRoot, "index.html");
if (fs.existsSync(indexHtmlPath)) {
  const relRoot = path.relative(process.cwd(), publicRoot) || ".";
  app.use("/*", serveStatic({ root: relRoot }));
  app.get("*", (c) => {
    const html = fs.readFileSync(indexHtmlPath, "utf8");
    return c.html(html);
  });
}

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(
    `[hub] listening on :${info.port}, device="${config.alexaDevice}", quiet_hours=${config.quietHours || "off"}, cf_access=${Boolean(config.cfAccessAud)}`,
  );
});

function shutdown(signal: string) {
  console.log(`[hub] received ${signal}, shutting down`);
  thermostat.stop();
  mqttBridge.stop();
  alexa.stop();
  server.close(() => process.exit(0));
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
