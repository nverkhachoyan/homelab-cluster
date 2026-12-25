import { definePlugin, readBody, z } from "../../server/sdk.js";
import { createHapClient, type PairingData } from "./hap-client.js";
import { ThermostatHistory } from "./history.js";
import { HVAC_MODES, Thermostat } from "./thermostat.js";
import type { ThermostatHistoryResponse } from "./types.js";

const REFRESH_INTERVAL_MS = 60_000;
const HISTORY_LIMIT = 100;

export const controlSchema = z
  .object({
    mode: z.enum(HVAC_MODES).optional(),
    targetTempF: z.number().min(50).max(90).optional(),
  })
  .refine(({ mode, targetTempF }) => mode !== undefined || targetTempF !== undefined, {
    message: "mode or targetTempF is required",
  });

export default definePlugin({
  settings: z.strictObject({
    name: z.string().default("Thermostat"),
    host: z.string(),
    port: z.number().default(80),
    deviceId: z.string(),
  }),

  setup({ settings, store, log, events, every }) {
    const pairing = store<PairingData>("pairing").read();
    if (!pairing) throw new Error("Not paired yet, see the plugin's README");

    const thermostat = new Thermostat({
      name: settings.name,
      history: new ThermostatHistory(store("history"), log),
      log,
      createClient: () => createHapClient(settings, pairing),
      onHvacStarted: (action) => events.emit("hvac-started", { action }),
    });
    every(REFRESH_INTERVAL_MS, () => thermostat.refresh());

    return {
      routes(app) {
        app.get("/status", (c) => c.json(thermostat.getStatus()));
        app.post("/control", async (c) =>
          c.json(await thermostat.control(await readBody(c, controlSchema))),
        );
        app.get("/history", (c) => {
          const history: ThermostatHistoryResponse = {
            events: thermostat.getHistory(HISTORY_LIMIT),
          };
          return c.json(history);
        });
      },
      stop: () => thermostat.stop(),
    };
  },
});
