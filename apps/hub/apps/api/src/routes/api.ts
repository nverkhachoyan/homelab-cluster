import { Hono } from "hono";
import type {
  CreateTaskRequest,
  HubStatus,
  SmarthomeActionResponse,
  SmarthomeEntity,
  UpdateTaskRequest,
} from "@hub/shared";
import type { Config } from "../config.js";
import { errorMessage } from "../errors.js";
import { isInQuietHours } from "../quiet-hours.js";
import type { Services } from "../services.js";
import { ValidationError, parseSmarthomeAction } from "../validation.js";

export function createApiRoutes(
  config: Config,
  services: Services,
  startedAtMs: number,
): Hono<{ Variables: { userEmail?: string } }> {
  const { alexa, mqtt, notifier, frigate, network, solar, backups, media } =
    services;
  const { alerts, notionTasks } = services;
  const app = new Hono<{ Variables: { userEmail?: string } }>();

  app.get("/status", (c) => {
    const status: HubStatus = {
      status: "ok",
      userEmail: c.get("userEmail"),
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
      quietHours: config.quietHours,
      inQuietHours: isInQuietHours(config.quietHours),
      alexa: alexa.getStatus(),
      mqtt: mqtt.getStatus(),
      alerts: alerts.getAlerts(),
      recentEventCount: frigate.getActivity().events.length,
    };
    return c.json(status);
  });

  app.get("/events", (c) => {
    return c.json(frigate.getActivity());
  });

  app.get("/frigate/snapshots/:camera/:label", (c) => {
    const image = frigate.getSnapshotImage(c.req.param("camera"), c.req.param("label"));
    if (!image) {
      return c.json({ error: "snapshot not found" }, 404);
    }
    return c.body(new Uint8Array(image), 200, {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    });
  });

  app.get("/notifications", (c) => {
    return c.json({ notifications: notifier.getLog() });
  });

  app.get("/alexa/devices", async (c) => {
    const devices = alexa.getDevices();
    let smarthome: SmarthomeEntity[] = [];
    try {
      smarthome = await alexa.getSmarthomeEntities();
    } catch (err) {
      console.warn("[api] failed fetching smarthome entities:", err);
    }
    return c.json({ devices, smarthome });
  });

  app.post("/alexa/smarthome", async (c) => {
    try {
      const request = parseSmarthomeAction(await c.req.json().catch(() => null));
      const data: SmarthomeActionResponse = { light: await alexa.controlSmarthome(request) };
      return c.json(data);
    } catch (err) {
      return c.json({ error: errorMessage(err) }, err instanceof ValidationError ? 400 : 502);
    }
  });

  app.get("/alexa/smarthome/:entityId/light", async (c) => {
    try {
      return c.json(await alexa.getLightState(c.req.param("entityId")));
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 502);
    }
  });

  app.get("/network", async (c) => {
    return c.json(await network.getStatus());
  });

  app.get("/solar", (c) => c.json(solar.getStatus()));

  app.get("/backups", (c) => c.json(backups.getStatus()));

  app.get("/media", async (c) => {
    const status = await media.getStatus();
    return c.json(status);
  });

  app.post("/media/scan", async (c) => {
    try {
      await media.triggerJellyfinScan();
      return c.json({ status: "started" });
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 502);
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
      return c.json({ error: errorMessage(err) }, 502);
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
      return c.json({ error: errorMessage(err) }, 502);
    }
  });

  return app;
}
