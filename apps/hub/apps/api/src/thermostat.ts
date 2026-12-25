import fs from "node:fs";
import { createRequire } from "node:module";
import type {
  HvacAction,
  HvacMode,
  ThermostatControlRequest,
  ThermostatStatus,
} from "@hub/shared";
import type { Config } from "./config.js";

const require = createRequire(import.meta.url);

interface HapCharacteristic {
  aid: number;
  iid: number;
  value?: unknown;
}

interface HapHttpClient {
  getCharacteristics(ids: string[]): Promise<{ characteristics: HapCharacteristic[] }>;
  setCharacteristics(values: Record<string, unknown>): Promise<unknown>;
  subscribeCharacteristics(ids: string[]): Promise<unknown>;
  on(event: string, listener: (...args: unknown[]) => void): void;
  close(): void;
}

interface HapControllerModule {
  HttpClient: new (
    deviceId: string,
    address: string,
    port: number,
    pairingData: Record<string, unknown>,
  ) => HapHttpClient;
}

const IID_CURRENT_STATE = 275; // 0=Off, 1=Heating, 2=Cooling
const IID_TARGET_STATE = 276;  // 0=Off, 1=Heat, 2=Cool, 3=Auto
const IID_CURRENT_TEMP = 277;  // °C
const IID_TARGET_TEMP = 278;   // °C

const CHAR_IDS = [
  `1.${IID_CURRENT_STATE}`,
  `1.${IID_TARGET_STATE}`,
  `1.${IID_CURRENT_TEMP}`,
  `1.${IID_TARGET_TEMP}`,
];

function cToF(c: number): number {
  return Math.round((c * 9) / 5 + 32);
}

function fToC(f: number): number {
  // HomeKit thermostats step in 0.5°C increments
  return Math.round((((f - 32) * 5) / 9) * 2) / 2;
}

function toHvacAction(val: unknown): HvacAction {
  if (val === 1) return "heating";
  if (val === 2) return "cooling";
  return "idle";
}

function toHvacMode(val: unknown): HvacMode {
  if (val === 1) return "heat";
  if (val === 2) return "cool";
  if (val === 3) return "auto";
  return "off";
}

function fromHvacMode(mode: HvacMode): number {
  if (mode === "heat") return 1;
  if (mode === "cool") return 2;
  if (mode === "auto") return 3;
  return 0;
}

export class ThermostatService {
  private client?: HapHttpClient;
  private pairingData?: Record<string, unknown>;
  private pollTimer?: ReturnType<typeof setInterval>;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private hvacListeners: Array<(action: "heating" | "cooling") => void> = [];
  private status: ThermostatStatus;

  constructor(private readonly config: Config) {
    this.status = {
      configured: Boolean(config.thermostatHost && config.thermostatDeviceId),
      online: false,
      name: "Honeywell T5/T6",
      host: config.thermostatHost,
      currentTempF: null,
      targetTempF: null,
      mode: "off",
      action: "idle",
    };
  }

  onHvacActivated(listener: (action: "heating" | "cooling") => void): void {
    this.hvacListeners.push(listener);
  }

  getStatus(): ThermostatStatus {
    return { ...this.status };
  }

  start(): void {
    if (!this.config.thermostatHost || !this.config.thermostatDeviceId) {
      this.status.configured = false;
      return;
    }
    if (!fs.existsSync(this.config.thermostatPairingFile)) {
      this.status.configured = false;
      this.status.error = `Pairing file not found at ${this.config.thermostatPairingFile}`;
      console.warn(`[thermostat] ${this.status.error}`);
      return;
    }
    try {
      this.pairingData = JSON.parse(
        fs.readFileSync(this.config.thermostatPairingFile, "utf8"),
      ) as Record<string, unknown>;
      this.status.configured = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.status.configured = false;
      this.status.error = `Failed reading pairing file: ${msg}`;
      console.error(`[thermostat] ${this.status.error}`);
      return;
    }

    void this.connectAndSubscribe();
    this.pollTimer = setInterval(() => {
      void this.poll();
    }, 60_000);
  }

  stop(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    try {
      this.client?.close();
    } catch {
      // ignore
    }
    this.client = undefined;
  }

  private createClient(): HapHttpClient {
    const hap = require("hap-controller") as HapControllerModule;
    return new hap.HttpClient(
      this.config.thermostatDeviceId,
      this.config.thermostatHost,
      this.config.thermostatPort,
      this.pairingData!,
    );
  }

  private scheduleReconnect(delayMs = 15_000): void {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.connectAndSubscribe();
    }, delayMs);
  }

  private async connectAndSubscribe(): Promise<void> {
    if (!this.pairingData) return;
    try {
      this.client?.close();
    } catch {
      // ignore
    }
    try {
      const client = this.createClient();
      this.client = client;

      client.on("event", (ev: unknown) => {
        const parsed = ev as { characteristics?: HapCharacteristic[] } | null;
        if (parsed?.characteristics) {
          this.applyCharacteristics(parsed.characteristics, true);
        }
      });

      const res = await client.getCharacteristics(CHAR_IDS);
      this.applyCharacteristics(res.characteristics, false);

      try {
        await client.subscribeCharacteristics(CHAR_IDS);
        console.log(
          `[thermostat] subscribed to HomeKit push events at ${this.config.thermostatHost}:${this.config.thermostatPort} (${this.status.currentTempF}°F, ${this.status.action})`,
        );
      } catch (subErr) {
        const msg = subErr instanceof Error ? subErr.message : String(subErr);
        console.warn(`[thermostat] push subscribe warning (falling back to polling): ${msg}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.status.online = false;
      this.status.error = msg;
      console.error(`[thermostat] connect failed: ${msg}`);
      this.scheduleReconnect();
    }
  }

  private async poll(): Promise<void> {
    if (!this.pairingData) return;
    try {
      if (!this.client) {
        await this.connectAndSubscribe();
        return;
      }
      const res = await this.client.getCharacteristics(CHAR_IDS);
      this.applyCharacteristics(res.characteristics, true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.status.online = false;
      this.status.error = msg;
      console.warn(`[thermostat] poll failed (reconnecting): ${msg}`);
      this.scheduleReconnect(5_000);
    }
  }

  private applyCharacteristics(chars: HapCharacteristic[], emitTransitions: boolean): void {
    const prevAction = this.status.action;
    for (const c of chars) {
      if (c.iid === IID_CURRENT_STATE && typeof c.value === "number") {
        this.status.action = toHvacAction(c.value);
      } else if (c.iid === IID_TARGET_STATE && typeof c.value === "number") {
        this.status.mode = toHvacMode(c.value);
      } else if (c.iid === IID_CURRENT_TEMP && typeof c.value === "number") {
        this.status.currentTempF = cToF(c.value);
      } else if (c.iid === IID_TARGET_TEMP && typeof c.value === "number") {
        this.status.targetTempF = cToF(c.value);
      }
    }
    this.status.online = true;
    this.status.error = undefined;
    this.status.updatedAt = new Date().toISOString();

    if (
      emitTransitions &&
      prevAction === "idle" &&
      (this.status.action === "heating" || this.status.action === "cooling")
    ) {
      const nextAction = this.status.action;
      console.log(`[thermostat] HVAC transitioned idle -> ${nextAction}`);
      for (const fn of this.hvacListeners) {
        try {
          fn(nextAction);
        } catch (err) {
          console.error("[thermostat] HVAC listener error:", err);
        }
      }
    }
  }

  async control(req: ThermostatControlRequest): Promise<ThermostatStatus> {
    if (!this.pairingData) {
      throw new Error("Thermostat is not paired");
    }
    const payload: Record<string, unknown> = {};
    if (req.mode !== undefined) {
      payload[`1.${IID_TARGET_STATE}`] = fromHvacMode(req.mode);
    }
    if (req.targetTempF !== undefined) {
      const clampedF = Math.max(50, Math.min(90, req.targetTempF));
      payload[`1.${IID_TARGET_TEMP}`] = fToC(clampedF);
    }
    if (Object.keys(payload).length === 0) {
      return this.getStatus();
    }

    const client = this.client ?? this.createClient();
    await client.setCharacteristics(payload);
    const res = await client.getCharacteristics(CHAR_IDS);
    this.applyCharacteristics(res.characteristics, true);
    return this.getStatus();
  }
}
