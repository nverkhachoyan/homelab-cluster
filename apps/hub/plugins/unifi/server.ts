import { definePlugin, z } from "../../server/sdk.js";
import { RouterHealth } from "./health.js";

export default definePlugin({
  settings: z.strictObject({
    url: z.url(),
    apiKey: z.string(),
    site: z.string().default("default"),
    certificateName: z.string().default("unifi.local"),
  }),

  setup({ settings, log }) {
    const router = new RouterHealth(settings, log);

    return {
      routes: (app) => app.get("/status", async (c) => c.json(await router.getStatus())),
    };
  },
});
