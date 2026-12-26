import { definePlugin, z } from "../../server/sdk.js";
import { AlexaClient } from "./client.js";
import type { AlexaOverview } from "./types.js";

export default definePlugin({
  settings: z.strictObject({
    defaultDevice: z.string(),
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

    return {
      routes(app) {
        app.get("/devices", (c) => {
          const overview: AlexaOverview = {
            defaultDevice: settings.defaultDevice,
            devices: alexa.getDevices(),
          };
          return c.json(overview);
        });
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
