import { definePlugin, readBody, z } from "../../server/sdk.js";
import { Blinds } from "./blinds.js";
import { createMatterClient } from "./matter-client.js";
import type { MatterOverview } from "./types.js";

const REFRESH_INTERVAL_MS = 5 * 60_000;

export const commandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["open", "close", "stop"]) }),
  z.strictObject({ action: z.literal("position"), closedPercent: z.int().min(0).max(100) }),
]);

export default definePlugin({
  settings: z.strictObject({
    url: z.url({ protocol: /^wss?$/ }),
    blinds: z
      .array(
        z.strictObject({
          name: z.string(),
          nodeId: z.int().positive(),
          endpoint: z.int().positive().default(1),
        }),
      )
      .min(1),
  }),

  setup({ settings, every, log }) {
    const client = createMatterClient(settings.url);
    const blinds = settings.blinds.map((device) => new Blinds({ ...device, client, log }));
    for (const blind of blinds) every(REFRESH_INTERVAL_MS, () => blind.refresh());

    return {
      routes(app) {
        app.get("/status", (c) => {
          const overview: MatterOverview = { blinds: blinds.map((blind) => blind.getStatus()) };
          return c.json(overview);
        });
        app.post("/blinds/:id", async (c) => {
          const blind = blinds.find(({ id }) => id === c.req.param("id"));
          if (!blind) return c.json({ error: "There are no blinds with this id" }, 404);
          return c.json(await blind.control(await readBody(c, commandSchema)));
        });
      },
      alerts: () => blinds.flatMap((blind) => blind.getAlerts()),
      stop: () => blinds.forEach((blind) => blind.stop()),
    };
  },
});
