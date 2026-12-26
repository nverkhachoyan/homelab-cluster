import { HTTPException } from "hono/http-exception";
import { definePlugin, readBody, z } from "../../server/sdk.js";
import { Blinds } from "./blinds.js";
import { Light } from "./lights.js";
import { createMatterClient } from "./matter-client.js";
import { Scheduler } from "./schedule.js";
import type { MatterOverview, ScheduledBlinds } from "./types.js";

const BLINDS_REFRESH_MS = 5 * 60_000;
const LIGHTS_REFRESH_MS = 30_000;
const SCHEDULE_INTERVAL_MS = 30_000;
const MAX_MOVES = 12;

const openPercent = z.int().min(0).max(100);

export const commandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["open", "close", "stop"]) }),
  z.strictObject({ action: z.literal("position"), openPercent }),
]);

export const lightCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["on", "off"]) }),
  z.strictObject({ action: z.literal("brightness"), brightness: z.int().min(1).max(100) }),
  z.strictObject({ action: z.literal("color"), hue: z.int().min(0).max(360) }),
  z.strictObject({ action: z.literal("white"), kelvin: z.int().min(1_000).max(20_000) }),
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

const deviceList = z
  .array(
    z.strictObject({
      name: z.string(),
      nodeId: z.int().positive(),
      endpoint: z.int().positive().default(1),
    }),
  )
  .default([]);

export default definePlugin({
  settings: z.strictObject({
    url: z.url({ protocol: /^wss?$/ }),
    blinds: deviceList,
    lights: deviceList,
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
      every(BLINDS_REFRESH_MS, () => blinds.refresh());
      every(SCHEDULE_INTERVAL_MS, () => scheduler.check());
      return { blinds, scheduler };
    });
    type Device = (typeof devices)[number];
    const lights = settings.lights.map((device) => {
      const light = new Light({ ...device, client, log });
      every(LIGHTS_REFRESH_MS, () => light.refresh());
      return light;
    });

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
          const overview: MatterOverview = {
            blinds: devices.map(describe),
            lights: lights.map((light) => light.getStatus()),
          };
          return c.json(overview);
        });
        app.post("/blinds/:id", async (c) => {
          const device = findDevice(c.req.param("id"));
          await device.blinds.control(await readBody(c, commandSchema));
          return c.json(describe(device));
        });
        app.post("/lights/:id", async (c) => {
          const light = lights.find(({ id }) => id === c.req.param("id"));
          if (!light) throw new HTTPException(404, { message: "There is no light with this id" });
          return c.json(await light.control(await readBody(c, lightCommandSchema)));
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
