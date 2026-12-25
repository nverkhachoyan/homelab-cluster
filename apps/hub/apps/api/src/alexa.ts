import AlexaRemote from "alexa-remote2";
import type {
  AlexaDevice,
  LightState,
  NotifyMode,
  SmarthomeActionRequest,
  SmarthomeEntity,
} from "@hub/shared";
import type { Config } from "./config.js";
import { readJsonFile, writeJsonFile } from "./json-file.js";
import {
  applyLightSetting,
  findFailure,
  parseLightState,
  readLightFeatures,
  toAlexaParameters,
  type SmarthomeResponse,
} from "./lights.js";

export type AlexaState = "initializing" | "waiting_proxy" | "ready" | "error";

const ENTITY_CACHE_TTL_MS = 5 * 60_000;
const LIGHT_CACHE_TTL_MS = 60_000;
const CONTROLLABLE_PROVIDERS = new Set(["LIGHT", "SMARTPLUG", "SWITCH"]);

function smarthomeResult(
  send: (callback: (err?: Error | null, data?: unknown) => void) => void,
): Promise<SmarthomeResponse> {
  return new Promise((resolve, reject) => {
    send((err, data) => {
      if (err) return reject(err);
      const response = (data ?? {}) as SmarthomeResponse;
      const failure = findFailure(response);
      if (failure) return reject(new Error(failure));
      resolve(response);
    });
  });
}

export class AlexaService {
  private alexa = new AlexaRemote();
  private state: AlexaState = "initializing";
  private lastError?: string;
  private entityCache?: { fetchedAt: number; entities: SmarthomeEntity[] };
  private lightCache = new Map<string, { fetchedAt: number; state: LightState }>();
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
    } catch (err) {
      console.warn("[alexa] stop failed:", err);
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
    if (this.entityCache && Date.now() - this.entityCache.fetchedAt < ENTITY_CACHE_TTL_MS) {
      return this.entityCache.entities;
    }
    const entities = await this.fetchSmarthomeEntities();
    this.entityCache = { fetchedAt: Date.now(), entities };
    return entities;
  }

  private fetchSmarthomeEntities(): Promise<SmarthomeEntity[]> {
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
                light: provider === "LIGHT" ? readLightFeatures(e.supportedOperations) : undefined,
              };
            }),
        );
      });
    });
  }

  private requireReady(): void {
    if (this.state !== "ready") throw new Error(`Alexa not ready (state=${this.state})`);
  }

  async controlSmarthome(request: SmarthomeActionRequest): Promise<LightState | undefined> {
    this.requireReady();
    await smarthomeResult((callback) =>
      this.alexa.executeSmarthomeDeviceAction(
        request.entityId,
        toAlexaParameters(request),
        "APPLIANCE",
        callback,
      ),
    );
    const state = applyLightSetting(this.lightCache.get(request.entityId)?.state, request);
    if (state) this.lightCache.set(request.entityId, { fetchedAt: Date.now(), state });
    return state;
  }

  async getLightState(entityId: string): Promise<LightState> {
    const cached = this.lightCache.get(entityId);
    if (cached && Date.now() - cached.fetchedAt < LIGHT_CACHE_TTL_MS) return cached.state;
    this.requireReady();
    const { deviceStates } = await smarthomeResult((callback) =>
      this.alexa.querySmarthomeDevices(entityId, "ENTITY", callback),
    );
    const state = parseLightState(deviceStates?.[0]?.capabilityStates ?? []);
    if (Object.values(state).every((value) => value === null)) {
      throw new Error("The light did not report its settings");
    }
    this.lightCache.set(entityId, { fetchedAt: Date.now(), state });
    return state;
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

  private loadCookie(): unknown {
    return readJsonFile(this.config.alexaCookieFile);
  }

  private persistCookie(): void {
    if (this.alexa.cookieData) {
      writeJsonFile(this.config.alexaCookieFile, this.alexa.cookieData);
    }
  }
}
