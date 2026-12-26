import {
  errorMessage,
  type Logger,
  type NotifyMode,
  type StatusPill,
  type Store,
} from "../../server/sdk.js";
import { createAlexaRemote } from "./alexa-remote.js";
import type { AlexaDevice } from "./types.js";

type AlexaState = "initializing" | "waiting_proxy" | "ready" | "error";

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

  private requireReady(): void {
    if (this.state === "waiting_proxy") {
      throw new Error(`Alexa is not signed in yet (open ${this.loginUrl})`);
    }
    if (this.state !== "ready") throw new Error(`Alexa is not ready (${this.state})`);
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
