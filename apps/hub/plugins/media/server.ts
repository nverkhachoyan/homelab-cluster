import { definePlugin, z } from "../../server/sdk.js";
import { Jellyfin } from "./jellyfin.js";
import { RealDebrid } from "./real-debrid.js";
import type { MediaStatus } from "./types.js";

export default definePlugin({
  settings: z.strictObject({
    jellyfin: z.strictObject({ url: z.url(), apiKey: z.string() }),
    realDebridToken: z.string().optional(),
  }),

  setup({ settings }) {
    const jellyfin = new Jellyfin(settings.jellyfin);
    const realDebrid = settings.realDebridToken ? new RealDebrid(settings.realDebridToken) : null;

    async function getStatus(): Promise<MediaStatus> {
      const [jellyfinStatus, realDebridStatus] = await Promise.all([
        jellyfin.getStatus(),
        realDebrid?.getStatus() ?? null,
      ]);
      return { jellyfin: jellyfinStatus, realDebrid: realDebridStatus };
    }

    return {
      routes(app) {
        app.get("/status", async (c) => c.json(await getStatus()));
        app.post("/scan", async (c) => {
          await jellyfin.scanLibrary();
          return c.json({ status: "started" });
        });
      },
    };
  },
});
