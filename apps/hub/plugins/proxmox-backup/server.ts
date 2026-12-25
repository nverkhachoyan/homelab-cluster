import { definePlugin, z } from "../../server/sdk.js";
import { BackupServer } from "./backups.js";

const POLL_INTERVAL_MS = 10 * 60_000;

export default definePlugin({
  settings: z.strictObject({
    url: z.url(),
    datastore: z.string(),
    tokenId: z.string(),
    tokenSecret: z.string(),
    certificateName: z.string(),
    staleAfterHours: z.number().positive().default(36),
  }),

  setup({ settings, log, every }) {
    const server = new BackupServer(settings, log);
    every(POLL_INTERVAL_MS, () => server.poll());

    return {
      routes: (app) => app.get("/status", (c) => c.json(server.getStatus())),
      alerts: () => server.getAlerts(),
    };
  },
});
