import fs from "node:fs";
import path from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { z } from "zod";
import { createAuthenticator } from "./auth.js";
import type { HubConfig } from "./config.js";
import { errorResponse, readBody } from "./http.js";
import { createMcpRoutes } from "./mcp/routes.js";
import { createSpeechTools } from "./mcp/speech-tools.js";
import type { Notifier } from "./notifier.js";
import type { PluginHost } from "./plugin-host.js";
import { isInQuietHours } from "./quiet-hours.js";
import type { HubAlert, HubStatus, NotifyMode } from "./types.js";

const notifySchema = z.object({
  message: z.string().trim().min(1),
  urgent: z.boolean().default(false),
  device: z.string().optional(),
});

interface AppOptions {
  config: HubConfig;
  host: PluginHost;
  notifier: Notifier;
  isMqttConnected(): boolean | null;
  webDir: string;
}

function collectAlerts(host: PluginHost): HubAlert[] {
  return host.plugins.flatMap(({ id, error, parts }) => {
    const messages = error ? [`The ${id} plugin could not start.`] : (parts.alerts?.() ?? []);
    return messages.map((message) => ({ plugin: id, message }));
  });
}

export function createApp({ config, host, notifier, isMqttConnected, webDir }: AppOptions) {
  const app = new Hono<{ Variables: { userEmail?: string } }>();
  const authenticate = createAuthenticator(config);
  const startedAtMs = Date.now();
  const { title, links, quietHours } = config;

  app.onError(errorResponse);
  app.get("/healthz", (c) => c.json({ status: "ok" }));

  app.use("*", async (c, next) => {
    const auth = await authenticate(c.req.raw.headers);
    if (!auth.ok) {
      console.warn(`[http] rejected unauthenticated ${c.req.method} ${c.req.path}`);
      return c.json({ error: "unauthorized" }, 401);
    }
    c.set("userEmail", auth.email);
    return next();
  });

  app.get("/api/status", (c) => {
    const status: HubStatus = {
      title,
      links,
      userEmail: c.get("userEmail"),
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
      quietHours: { range: quietHours, active: isInQuietHours(quietHours) },
      mqttConnected: isMqttConnected(),
      plugins: host.plugins.map(({ id, error, parts }) => ({ id, error, pill: parts.pill?.() })),
      alerts: collectAlerts(host),
    };
    return c.json(status);
  });

  app.get("/api/notifications", (c) => c.json({ notifications: notifier.getLog() }));

  for (const mode of ["speak", "announce"] satisfies NotifyMode[]) {
    app.post(`/${mode}`, async (c) => {
      const request = await readBody(c, notifySchema);
      return c.json(await notifier.send({ ...request, mode, source: "http" }));
    });
  }

  const speechTools = notifier.speaker ? createSpeechTools(quietHours, notifier) : [];
  const pluginTools = host.plugins.flatMap(({ parts }) => parts.tools ?? []);
  app.route("/", createMcpRoutes([...speechTools, ...pluginTools]));

  for (const { id, parts } of host.plugins) {
    const pluginApp = new Hono();
    pluginApp.onError(errorResponse);
    parts.routes?.(pluginApp);
    app.route(`/api/plugins/${id}`, pluginApp);
  }
  app.all("/api/*", (c) => c.json({ error: "not found" }, 404));

  const indexFile = path.join(webDir, "index.html");
  if (fs.existsSync(indexFile)) {
    app.use("/*", serveStatic({ root: path.relative(process.cwd(), webDir) || "." }));
    app.get("*", (c) => c.html(fs.readFileSync(indexFile, "utf8")));
  }
  return app;
}
