import fs from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createAuthenticator } from "./auth.js";
import { loadConfig } from "./config.js";
import { createApiRoutes } from "./routes/api.js";
import { createClimateRoutes } from "./routes/climate.js";
import { createMcpRoutes } from "./routes/mcp.js";
import { createNotifyRoutes } from "./routes/notify.js";
import { createServices, startServices, stopServices } from "./services.js";

const config = loadConfig();
const services = createServices(config);
const authenticate = createAuthenticator(config);
const startedAtMs = Date.now();

const app = new Hono<{ Variables: { userEmail?: string } }>();

app.get("/healthz", (c) => c.json({ status: "ok" }));

app.use("*", async (c, next) => {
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

app.route("/", createNotifyRoutes(services.notifier));
app.route("/", createMcpRoutes(config, services));
app.route("/api", createApiRoutes(config, services, startedAtMs));
app.route("/api", createClimateRoutes(services));

const publicRoot = path.resolve(config.publicDir);
const indexHtmlPath = path.join(publicRoot, "index.html");
if (fs.existsSync(indexHtmlPath)) {
  const relRoot = path.relative(process.cwd(), publicRoot) || ".";
  app.use("/*", serveStatic({ root: relRoot }));
  app.get("*", (c) => c.html(fs.readFileSync(indexHtmlPath, "utf8")));
}

startServices(services);

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(
    `[hub] listening on :${info.port}, device="${config.alexaDevice}", quiet_hours=${config.quietHours || "off"}, cf_access=${Boolean(config.cfAccessAud)}`,
  );
});

function shutdown(signal: string) {
  console.log(`[hub] received ${signal}, shutting down`);
  stopServices(services);
  server.close(() => process.exit(0));
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
