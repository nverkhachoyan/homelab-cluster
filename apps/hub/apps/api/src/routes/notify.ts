import { Hono, type Context } from "hono";
import type { NotifyMode, NotifyRequest } from "@hub/shared";
import { errorMessage } from "../errors.js";
import type { Notifier } from "../notifier.js";

export function createNotifyRoutes(notifier: Notifier): Hono {
  const app = new Hono();

  async function handleNotify(c: Context, mode: NotifyMode) {
    const body = (await c.req.json().catch(() => null)) as Partial<NotifyRequest> | null;
    if (!body || typeof body !== "object") {
      return c.json({ error: "body must be JSON" }, 400);
    }
    const message = String(body.message ?? "").trim();
    if (!message) {
      return c.json({ error: "message is required" }, 400);
    }
    try {
      const outcome = await notifier.send({
        mode,
        message,
        urgent: Boolean(body.urgent),
        device: body.device,
        source: "http",
      });
      return c.json(outcome);
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 502);
    }
  }

  app.post("/speak", (c) => handleNotify(c, "speak"));
  app.post("/announce", (c) => handleNotify(c, "announce"));

  return app;
}
