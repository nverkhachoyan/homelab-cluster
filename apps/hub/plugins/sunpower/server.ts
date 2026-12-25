import { definePlugin, z } from "../../server/sdk.js";
import { SolarMonitor } from "./monitor.js";

const POLL_INTERVAL_MS = 5 * 60_000;

export default definePlugin({
  settings: z.strictObject({ url: z.url(), password: z.string() }),

  setup({ settings, store, log, every }) {
    const monitor = new SolarMonitor(settings, store("history"), log);
    every(POLL_INTERVAL_MS, () => monitor.poll());

    return {
      routes: (app) => app.get("/status", (c) => c.json(monitor.getStatus())),
    };
  },
});
