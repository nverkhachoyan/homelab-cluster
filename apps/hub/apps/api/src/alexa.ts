import fs from "node:fs";
import path from "node:path";
import AlexaRemote from "alexa-remote2";
import type {
  AlexaDevice,
  NotificationLogEntry,
  NotifyMode,
  SmarthomeEntity,
} from "@hub/shared";
import type { Config } from "./config.js";

export type AlexaState = "initializing" | "waiting_proxy" | "ready" | "error";

const MAX_NOTIFICATION_LOG = 30;
const CONTROLLABLE_PROVIDERS = new Set(["LIGHT", "SMARTPLUG", "SWITCH"]);

export class AlexaService {
  private alexa = new AlexaRemote();
  private state: AlexaState = "initializing";
  private lastError?: string;
  private notificationLog: NotificationLogEntry[] = [];
  private readonly config: Config;

  constructor(config: Config) {
    this.config = config;
  }

  getStatus() {
    return {
      state: this.state,
      deviceCount: this.getDevices().length,
      defaultDevice: this.config.alexaDevice,
      lastError: this.lastError,
    };
  }

  getNotificationLog(): NotificationLogEntry[] {
    return [...this.notificationLog];
  }

  recordNotification(entry: Omit<NotificationLogEntry, "id" | "timestamp">): void {
    this.notificationLog.unshift({
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
    });
    if (this.notificationLog.length > MAX_NOTIFICATION_LOG) {
      this.notificationLog.length = MAX_NOTIFICATION_LOG;
    }
  }

  start(): void {
    const savedCookie = this.loadCookie();
    this.state = savedCookie ? "initializing" : "waiting_proxy";

    this.alexa.on("cookie", () => {
      this.persistCookie();
    });

    const options = {
      cookie: savedCookie,
      proxyOnly: true,
      proxyOwnIp: this.config.alexaProxyOwnIp,
      proxyPort: this.config.alexaProxyPort,
      proxyLogLevel: "warn",
      amazonPage: this.config.alexaAmazonPage,
      alexaServiceHost: this.config.alexaServiceHost,
      acceptLanguage: this.config.alexaLanguage,
      amazonPageProxyLanguage: this.config.alexaLanguage.replace("-", "_"),
      useWsMqtt: false,
      bluetooth: false,
      cookieRefreshInterval: 3 * 24 * 60 * 60 * 1000,
    };

    console.log(
      `[alexa] initializing (${savedCookie ? "saved cookie" : `proxy at http://${this.config.alexaProxyOwnIp}:${this.config.alexaProxyPort}`})`,
    );

    this.alexa.init(
      options,
      (err) => {
        if (err) {
          this.lastError = err.message;
          if (err.message.includes("open http")) {
            this.state = "waiting_proxy";
            console.warn(`[alexa] ${err.message}`);
          } else {
            this.state = "error";
            console.error(`[alexa] init error: ${err.message}`);
          }
          return;
        }
        this.state = "ready";
        this.lastError = undefined;
        this.persistCookie();
        console.log(`[alexa] ready (${this.getDevices().length} devices)`);
      },
      (refreshErr) => {
        if (refreshErr) {
          console.error(`[alexa] cookie refresh failed: ${refreshErr.message}`);
          this.lastError = refreshErr.message;
          return;
        }
        this.persistCookie();
        console.log("[alexa] cookie refreshed");
      },
    );
  }

  stop(): void {
    try {
      this.alexa.stop();
    } catch {
      // ignore shutdown errors
    }
  }

  getDevices(): AlexaDevice[] {
    const map = this.alexa.serialNumbers ?? {};
    return Object.values(map)
      .filter((d) => d.deviceFamily !== "VOX")
      .map((d) => ({
        serialNumber: d.serialNumber,
        name: d.accountName,
        family: d.deviceFamily,
        online: Boolean(d.online),
      }));
  }

  async getSmarthomeEntities(): Promise<SmarthomeEntity[]> {
    if (this.state !== "ready") {
      return [];
    }
    return new Promise((resolve, reject) => {
      this.alexa.getSmarthomeEntities((err, data) => {
        if (err) return reject(err);
        const list = Array.isArray(data) ? data : [];
        resolve(
          list
            .filter((e) => !e.id.startsWith("virtual@"))
            .map((e) => {
              const provider = e.providerData?.deviceType;
              return {
                id: e.id,
                name: e.displayName ?? e.id,
                description: e.description ?? "",
                provider,
                controllable: Boolean(provider && CONTROLLABLE_PROVIDERS.has(provider)),
              };
            }),
        );
      });
    });
  }

  async setSmarthomePower(entityId: string, action: "turnOn" | "turnOff"): Promise<void> {
    if (this.state !== "ready") {
      throw new Error(`Alexa not ready (state=${this.state})`);
    }
    await new Promise<void>((resolve, reject) => {
      this.alexa.executeSmarthomeDeviceAction(entityId, { action }, "APPLIANCE", (err, res) => {
        if (err) return reject(err);
        const parsed = res as { errors?: Array<{ code?: string; message?: string }> } | undefined;
        if (parsed?.errors && parsed.errors.length > 0) {
          const first = parsed.errors[0];
          return reject(new Error(first.message || first.code || "Smarthome action failed"));
        }
        resolve();
      });
    });
  }

  async notify(mode: NotifyMode, message: string, deviceName?: string): Promise<void> {
    if (this.state !== "ready") {
      throw new Error(
        this.state === "waiting_proxy"
          ? `Alexa not signed in yet (open http://${this.config.alexaProxyOwnIp}:${this.config.alexaProxyPort})`
          : `Alexa not ready (state=${this.state})`,
      );
    }

    const target = (deviceName || this.config.alexaDevice).trim();
    const device = this.alexa.find(target);
    if (!device) {
      throw new Error(`Alexa device not found: "${target}"`);
    }

    const command = mode === "announce" ? "announcement" : "speak";
    await new Promise<void>((resolve, reject) => {
      this.alexa.sendSequenceCommand(device, command, message, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  }

  private loadCookie(): unknown | undefined {
    try {
      if (!fs.existsSync(this.config.alexaCookieFile)) return undefined;
      const raw = fs.readFileSync(this.config.alexaCookieFile, "utf8");
      return JSON.parse(raw);
    } catch (err) {
      console.warn(`[alexa] failed reading ${this.config.alexaCookieFile}:`, err);
      return undefined;
    }
  }

  private persistCookie(): void {
    if (!this.alexa.cookieData) return;
    try {
      fs.mkdirSync(path.dirname(this.config.alexaCookieFile), { recursive: true });
      const tmp = `${this.config.alexaCookieFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.alexa.cookieData), { mode: 0o600 });
      fs.renameSync(tmp, this.config.alexaCookieFile);
    } catch (err) {
      console.error(`[alexa] failed saving ${this.config.alexaCookieFile}:`, err);
    }
  }
}
