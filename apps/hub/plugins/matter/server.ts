import { definePlugin, readBody, z } from "../../server/sdk.js";
import { Blinds } from "./blinds.js";
import { createMatterClient } from "./matter-client.js";
import { BlindsSchedule } from "./schedule.js";
import type { MatterOverview } from "./types.js";

const REFRESH_INTERVAL_MS = 5 * 60_000;
const SCHEDULE_INTERVAL_MS = 30_000;

const closedPercent = z.int().min(0).max(100);

export const commandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["open", "close", "stop"]) }),
  z.strictObject({ action: z.literal("position"), closedPercent }),
]);

export const scheduleSchema = z.array(
  z.strictObject({ at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), closedPercent }),
);

export default definePlugin({
  settings: z.strictObject({
    url: z.url({ protocol: /^wss?$/ }),
    blinds: z
      .array(
        z.strictObject({
          name: z.string(),
          nodeId: z.int().positive(),
          endpoint: z.int().positive().default(1),
          schedule: scheduleSchema.default([]),
        }),
      )
      .min(1),
  }),

  setup({ settings, every, log, store }) {
    const client = createMatterClient(settings.url);
    const devices = settings.blinds.map(({ schedule: moves, ...device }) => {
      const blinds = new Blinds({ ...device, client, log });
      const schedule = new BlindsSchedule({
        name: device.name,
        moves,
        store: store(`schedule-${blinds.id}`),
        log,
        moveTo: (closedPercent) => blinds.control({ action: "position", closedPercent }),
      });
      every(REFRESH_INTERVAL_MS, () => blinds.refresh());
      every(SCHEDULE_INTERVAL_MS, () => schedule.check());
      return { blinds, schedule };
    });

    return {
      routes(app) {
        app.get("/status", (c) => {
          const overview: MatterOverview = {
            blinds: devices.map(({ blinds, schedule }) => ({
              ...blinds.getStatus(),
              nextMove: schedule.getNext(),
            })),
          };
          return c.json(overview);
        });
        app.post("/blinds/:id", async (c) => {
          const device = devices.find(({ blinds }) => blinds.id === c.req.param("id"));
          if (!device) return c.json({ error: "There are no blinds with this id" }, 404);
          return c.json(await device.blinds.control(await readBody(c, commandSchema)));
        });
      },
      alerts: () =>
        devices.flatMap(({ blinds, schedule }) => [...blinds.getAlerts(), ...schedule.getAlerts()]),
      stop: () => devices.forEach(({ blinds }) => blinds.stop()),
    };
  },
});
