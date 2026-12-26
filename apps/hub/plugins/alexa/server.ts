import { definePlugin, errorMessage, readBody, z } from "../../server/sdk.js";
import { AlexaClient } from "./client.js";
import { LIGHT_COLORS, LIGHT_WHITES } from "./lights.js";
import type { AlexaOverview, SmarthomeActionResponse, SmarthomeEntity } from "./types.js";

const entityId = z.string().trim().min(1);

export const smarthomeActionSchema = z.discriminatedUnion("action", [
  z.object({ entityId, action: z.enum(["turnOn", "turnOff"]) }),
  z.object({
    entityId,
    action: z.literal("setBrightness"),
    brightness: z.number().min(1).max(100).transform(Math.round),
  }),
  z.object({ entityId, action: z.literal("setColor"), color: z.enum(LIGHT_COLORS) }),
  z.object({ entityId, action: z.literal("setColorTemperature"), white: z.enum(LIGHT_WHITES) }),
]);

export default definePlugin({
  settings: z.strictObject({
    defaultDevice: z.string(),
    hide: z.array(z.string()).default([]),
    language: z.string().default("en-US"),
    amazonPage: z.string().default("amazon.com"),
    serviceHost: z.string().default("pitangui.amazon.com"),
    loginProxy: z
      .strictObject({ host: z.string(), port: z.number() })
      .default({ host: "localhost", port: 3456 }),
  }),

  setup({ settings, store, log }) {
    const alexa = new AlexaClient(settings, store("auth"), log);
    alexa.start();

    async function listEntities(): Promise<SmarthomeEntity[]> {
      try {
        const entities = await alexa.getSmarthomeEntities();
        return entities.filter(({ name }) => !settings.hide.includes(name));
      } catch (err) {
        log.warn(`listing smart home devices failed: ${errorMessage(err)}`);
        return [];
      }
    }

    return {
      routes(app) {
        app.get("/devices", async (c) => {
          const overview: AlexaOverview = {
            defaultDevice: settings.defaultDevice,
            devices: alexa.getDevices(),
            smarthome: await listEntities(),
          };
          return c.json(overview);
        });
        app.post("/smarthome", async (c) => {
          const request = await readBody(c, smarthomeActionSchema);
          const response: SmarthomeActionResponse = {
            light: await alexa.controlSmarthome(request),
          };
          return c.json(response);
        });
        app.get("/smarthome/:entityId/light", async (c) =>
          c.json(await alexa.getLightState(c.req.param("entityId"))),
        );
      },
      pill: () => alexa.getPill(),
      speaker: {
        defaultDevice: settings.defaultDevice,
        speak: (mode, message, device) => alexa.speak(mode, message, device),
      },
      stop: () => alexa.stop(),
    };
  },
});
