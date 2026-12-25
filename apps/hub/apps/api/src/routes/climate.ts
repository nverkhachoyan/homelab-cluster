import { Hono } from "hono";
import type {
  ClimateStatus,
  ScentAutomationConfig,
  ThermostatHistoryResponse,
} from "@hub/shared";
import { errorMessage } from "../errors.js";
import type { Services } from "../services.js";
import { ValidationError, parseDiffuserCommand, parseThermostatRequest } from "../validation.js";

const HISTORY_LIMIT = 100;

export function createClimateRoutes({
  thermostat,
  diffuser,
}: Pick<Services, "thermostat" | "diffuser">): Hono {
  const app = new Hono();

  app.onError((err, c) =>
    c.json({ error: errorMessage(err) }, err instanceof ValidationError ? 400 : 502),
  );

  app.get("/climate", (c) => {
    const data: ClimateStatus = {
      thermostat: thermostat.getStatus(),
      diffuser: diffuser.getStatus(),
      automation: diffuser.getAutomation(),
    };
    return c.json(data);
  });

  app.get("/thermostat/history", (c) => {
    const data: ThermostatHistoryResponse = { events: thermostat.getHistory(HISTORY_LIMIT) };
    return c.json(data);
  });

  app.post("/thermostat", async (c) => {
    const request = parseThermostatRequest(await c.req.json().catch(() => null));
    return c.json({ thermostat: await thermostat.control(request) });
  });

  app.post("/diffuser", async (c) => {
    const command = parseDiffuserCommand(await c.req.json().catch(() => null));
    return c.json({ status: "sent", id: diffuser.sendCommand(command) }, 202);
  });

  app.patch("/diffuser/automation", async (c) => {
    const body = (await c.req.json().catch(() => null)) as Partial<ScentAutomationConfig> | null;
    if (!body) throw new ValidationError("JSON body is required");
    return c.json({ automation: diffuser.updateAutomation(body) });
  });

  return app;
}
