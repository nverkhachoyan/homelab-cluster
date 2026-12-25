import {
  errorMessage,
  type Logger,
  type NotifyMode,
  type StatusPill,
  type Store,
} from "../../server/sdk.js";
import { createAlexaRemote } from "./alexa-remote.js";
import {
  applyLightSetting,
  findFailure,
  parseLightState,
  readLightFeatures,
  toAlexaParameters,
  type SmarthomeResponse,
} from "./lights.js";
import type { AlexaDevice, LightState, SmarthomeActionRequest, SmarthomeEntity } from "./types.js";

type AlexaState = "initializing" | "waiting_proxy" | "ready" | "error";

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

const PILL_TONES: Record<AlexaState, StatusPill["tone"]> = {
  initializing: "warn",
  waiting_proxy: "warn",
  ready: "ok",
  error: "err",
};

export interface AlexaSettings {
  language: string;
  amazonPage: string;
  serviceHost: string;
  loginProxy: { host: string; port: number };
}

export class AlexaClient {
  private readonly alexa = createAlexaRemote();
  private state: AlexaState = "initializing";
  private entityCache?: { fetchedAt: number; entities: SmarthomeEntity[] };
  private lightCache = new Map<string, { fetchedAt: number; state: LightState }>();

  constructor(
    private readonly settings: AlexaSettings,
    private readonly auth: Store<unknown>,
    private readonly log: Logger,
  ) {}

  getPill(): StatusPill {
    return { text: `Alexa: ${this.state.replace("_", " ")}`, tone: PILL_TONES[this.state] };
  }

  start(): void {
    const { language, amazonPage, serviceHost } = this.settings;
    const savedCookie = this.auth.read();
    this.state = savedCookie ? "initializing" : "waiting_proxy";

    this.alexa.on("cookie", () => {
      this.persistCookie();
    });

    const options = {
      cookie: savedCookie,
      proxyOnly: true,
      proxyOwnIp: this.settings.loginProxy.host,
      proxyPort: this.settings.loginProxy.port,
      proxyLogLevel: "warn",
      amazonPage,
      alexaServiceHost: serviceHost,
      acceptLanguage: language,
      amazonPageProxyLanguage: language.replace("-", "_"),
      useWsMqtt: false,
      bluetooth: false,
      cookieRefreshInterval: 3 * 24 * 60 * 60 * 1000,
    };

    this.log.info(`initializing (${savedCookie ? "saved cookie" : `sign in at ${this.loginUrl}`})`);

    this.alexa.init(
      options,
      (err) => {
        if (err) {
          if (err.message.includes("open http")) {
            this.state = "waiting_proxy";
            this.log.warn(`${err.message}`);
          } else {
            this.state = "error";
            this.log.error(`init error: ${err.message}`);
          }
          return;
        }
        this.state = "ready";
        this.persistCookie();
        this.log.info(`ready (${this.getDevices().length} devices)`);
      },
      (refreshErr) => {
        if (refreshErr) {
          this.log.error(`cookie refresh failed: ${refreshErr.message}`);
          return;
        }
        this.persistCookie();
        this.log.info("cookie refreshed");
      },
    );
  }

  stop(): void {
    try {
      this.alexa.stop();
    } catch (err) {
      this.log.warn(`stop failed: ${errorMessage(err)}`);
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
    if (this.state === "waiting_proxy") {
      throw new Error(`Alexa is not signed in yet (open ${this.loginUrl})`);
    }
    if (this.state !== "ready") throw new Error(`Alexa is not ready (${this.state})`);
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

  async speak(mode: NotifyMode, message: string, deviceName: string): Promise<void> {
    this.requireReady();
    const device = this.alexa.find(deviceName);
    if (!device) throw new Error(`Alexa device not found: "${deviceName}"`);
    const command = mode === "announce" ? "announcement" : "speak";
    await new Promise<void>((resolve, reject) => {
      this.alexa.sendSequenceCommand(device, command, message, (err) =>
        err ? reject(err) : resolve(),
      );
    });
  }

  private get loginUrl(): string {
    const { host, port } = this.settings.loginProxy;
    return `http://${host}:${port}`;
  }

  private persistCookie(): void {
    if (this.alexa.cookieData) this.auth.write(this.alexa.cookieData);
  }
}
