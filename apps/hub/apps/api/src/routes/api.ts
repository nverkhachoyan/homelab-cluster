import { Hono } from "hono";
import {
  type ClimateStatus,
  type CreateTaskRequest,
  type DiffuserCommandRequest,
  type HubStatus,
  type ScentAutomationConfig,
  type SmarthomeActionRequest,
  type ThermostatControlRequest,
  type UpdateTaskRequest,
} from "@hub/shared";
import type { AlexaService } from "../alexa.js";
import type { Config } from "../config.js";
import type { DiffuserService } from "../diffuser.js";
import type { MediaService } from "../media.js";
import type { MqttBridge } from "../mqtt.js";
import type { NotionTasksService } from "../notion.js";
import { isInQuietHours } from "../quiet-hours.js";
import type { ThermostatService } from "../thermostat.js";

export function createApiRoutes(
  config: Config,
  alexa: AlexaService,
  mqttBridge: MqttBridge,
  media: MediaService,
  notionTasks: NotionTasksService,
  thermostat: ThermostatService,
  diffuser: DiffuserService,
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

  app.get("/tasks", async (c) => {
    const view = c.req.query("view") === "all" ? "all" : "daily";
    const includeDone = c.req.query("includeDone") === "true";
    const data = await notionTasks.listTasks({ view, includeDone });
    return c.json(data);
  });

  app.post("/tasks", async (c) => {
    const body = (await c.req.json().catch(() => null)) as Partial<CreateTaskRequest> | null;
    const title = String(body?.title ?? "").trim();
    if (!title) {
      return c.json({ error: "title is required" }, 400);
    }
    try {
      const task = await notionTasks.createTask({
        title,
        priority: body?.priority,
        dueDate: body?.dueDate,
        plannedDay: body?.plannedDay,
        description: body?.description,
      });
      return c.json({ task }, 201);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return c.json({ error: detail }, 502);
    }
  });

  app.patch("/tasks/:id", async (c) => {
    const id = c.req.param("id");
    const body = (await c.req.json().catch(() => null)) as Partial<UpdateTaskRequest> | null;
    if (!body || (body.status === undefined && body.priority === undefined)) {
      return c.json({ error: "status or priority is required" }, 400);
    }
    try {
      const task = await notionTasks.updateTask(id, {
        status: body.status,
        priority: body.priority,
      });
      return c.json({ task });
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return c.json({ error: detail }, 502);
    }
  });

  app.get("/climate", (c) => {
    const data: ClimateStatus = {
      thermostat: thermostat.getStatus(),
      diffuser: diffuser.getStatus(),
      automation: diffuser.getAutomation(),
    };
    return c.json(data);
  });

  app.post("/thermostat", async (c) => {
    const body = (await c.req.json().catch(() => null)) as ThermostatControlRequest | null;
    if (!body || (body.mode === undefined && body.targetTempF === undefined)) {
      return c.json({ error: "mode or targetTempF is required" }, 400);
    }
    try {
      const updated = await thermostat.control(body);
      return c.json({ thermostat: updated });
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return c.json({ error: detail }, 502);
    }
  });

  app.post("/diffuser", async (c) => {
    const body = (await c.req.json().catch(() => null)) as Partial<DiffuserCommandRequest> | null;
    const action = body?.action;
    if (action !== "on" && action !== "off" && action !== "burst" && action !== "refresh") {
      return c.json({ error: "action ('on' | 'off' | 'burst' | 'refresh') is required" }, 400);
    }
    try {
      diffuser.sendCommand({ action, durationSeconds: body?.durationSeconds });
      return c.json({ status: "sent", action });
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return c.json({ error: detail }, 502);
    }
  });

  app.patch("/diffuser/automation", async (c) => {
    const body = (await c.req.json().catch(() => null)) as Partial<ScentAutomationConfig> | null;
    if (!body) {
      return c.json({ error: "JSON body is required" }, 400);
    }
    const updated = diffuser.updateAutomation(body);
    return c.json({ automation: updated });
  });

  return app;
}
