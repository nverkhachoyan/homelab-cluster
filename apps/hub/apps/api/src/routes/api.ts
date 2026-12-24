import { Hono } from "hono";
import type { HubStatus, SmarthomeActionRequest } from "@hub/shared";
import type { AlexaService } from "../alexa.js";
import type { Config } from "../config.js";
import type { MediaService } from "../media.js";
import type { MqttBridge } from "../mqtt.js";
import { isInQuietHours } from "../quiet-hours.js";

export function createApiRoutes(
  config: Config,
  alexa: AlexaService,
  mqttBridge: MqttBridge,
  media: MediaService,
  startedAtMs: number,
): Hono<{ Variables: { userEmail?: string } }> {
  const app = new Hono<{ Variables: { userEmail?: string } }>();

  app.get("/status", (c) => {
    const status: HubStatus = {
      status: "ok",
      userEmail: c.get("userEmail"),
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
      quietHours: config.quietHours,
      inQuietHours: isInQuietHours(config.quietHours),
      alexa: alexa.getStatus(),
      mqtt: mqttBridge.getStatus(),
      recentEventCount: mqttBridge.getRecentEvents().length,
    };
    return c.json(status);
  });

  app.get("/events", (c) => {
    return c.json({ events: mqttBridge.getRecentEvents() });
  });

  app.get("/notifications", (c) => {
    return c.json({ notifications: alexa.getNotificationLog() });
  });

  app.get("/alexa/devices", async (c) => {
    const devices = alexa.getDevices();
    let smarthome: Awaited<ReturnType<AlexaService["getSmarthomeEntities"]>> = [];
    try {
      smarthome = await alexa.getSmarthomeEntities();
    } catch (err) {
      console.warn("[api] failed fetching smarthome entities:", err);
    }
    return c.json({ devices, smarthome });
  });

  app.post("/alexa/smarthome", async (c) => {
    const body = (await c.req.json().catch(() => null)) as Partial<SmarthomeActionRequest> | null;
    const entityId = String(body?.entityId ?? "").trim();
    const action = body?.action;
    if (!entityId || (action !== "turnOn" && action !== "turnOff")) {
      return c.json({ error: "entityId and action ('turnOn' | 'turnOff') are required" }, 400);
    }
    try {
      await alexa.setSmarthomePower(entityId, action);
      return c.json({ status: "ok", entityId, action });
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return c.json({ error: detail }, 502);
    }
  });

  app.get("/media", async (c) => {
    const status = await media.getStatus();
    return c.json(status);
  });

  app.post("/media/scan", async (c) => {
    try {
      await media.triggerJellyfinScan();
      return c.json({ status: "started" });
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return c.json({ error: detail }, 502);
    }
  });

  return app;
}
