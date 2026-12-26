import { HTTPException } from "hono/http-exception";
import { definePlugin, readBody, z } from "../../server/sdk.js";
import { Blinds } from "./blinds.js";
import { createMatterClient } from "./matter-client.js";
import { Scheduler } from "./schedule.js";
import type { MatterOverview, ScheduledBlinds } from "./types.js";

const REFRESH_INTERVAL_MS = 5 * 60_000;
const SCHEDULE_INTERVAL_MS = 30_000;
const MAX_MOVES = 12;

const openPercent = z.int().min(0).max(100);

export const commandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["open", "close", "stop"]) }),
  z.strictObject({ action: z.literal("position"), openPercent }),
]);

export const scheduleSchema = z.strictObject({
  enabled: z.boolean(),
  moves: z
    .array(
      z.strictObject({
        at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 19:00"),
        openPercent,
      }),
    )
    .max(MAX_MOVES)
    .refine((moves) => new Set(moves.map(({ at }) => at)).size === moves.length, {
      message: "Each time can be used only once",
    }),
});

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

  setup({ settings, every, log, store }) {
    const client = createMatterClient(settings.url);
    const devices = settings.blinds.map((device) => {
      const blinds = new Blinds({ ...device, client, log });
      const scheduler = new Scheduler({
        name: device.name,
        store: store(`schedule-${blinds.id}`),
        log,
        moveTo: (openPercent) => blinds.control({ action: "position", openPercent }),
      });
      every(REFRESH_INTERVAL_MS, () => blinds.refresh());
      every(SCHEDULE_INTERVAL_MS, () => scheduler.check());
      return { blinds, scheduler };
    });
    type Device = (typeof devices)[number];

    const describe = ({ blinds, scheduler }: Device): ScheduledBlinds => ({
      ...blinds.getStatus(),
      schedule: scheduler.get(),
      nextMove: scheduler.getNext(),
    });
    const findDevice = (id: string) => {
      const device = devices.find(({ blinds }) => blinds.id === id);
      if (!device) throw new HTTPException(404, { message: "There are no blinds with this id" });
      return device;
    };

    return {
      routes(app) {
        app.get("/status", (c) => {
          const overview: MatterOverview = { blinds: devices.map(describe) };
          return c.json(overview);
        });
        app.post("/blinds/:id", async (c) => {
          const device = findDevice(c.req.param("id"));
          await device.blinds.control(await readBody(c, commandSchema));
          return c.json(describe(device));
        });
        app.patch("/blinds/:id/schedule", async (c) => {
          const device = findDevice(c.req.param("id"));
          device.scheduler.update(await readBody(c, scheduleSchema));
          return c.json(describe(device));
        });
      },
      alerts: () =>
        devices.flatMap(({ blinds, scheduler }) => [
          ...blinds.getAlerts(),
          ...scheduler.getAlerts(),
        ]),
      stop: () => devices.forEach(({ blinds }) => blinds.stop()),
    };
  },
});
