import { Hono } from "hono";
import type { HubStatus } from "@hub/shared";
import type { AlexaService } from "../alexa.js";
import type { Config } from "../config.js";
import type { MqttBridge } from "../mqtt.js";
import { isInQuietHours } from "../quiet-hours.js";

export function createApiRoutes(
  config: Config,
  alexa: AlexaService,
  mqttBridge: MqttBridge,
  startedAtMs: number,
): Hono {
  const app = new Hono();

  app.get("/status", (c) => {
    const status: HubStatus = {
      status: "ok",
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

  return app;
}
