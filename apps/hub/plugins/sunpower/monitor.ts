import {
  HttpStatusError,
  errorMessage,
  getLocalJson,
  type Logger,
  type Store,
} from "../../server/sdk.js";
import { energyOn, localDate, recordDay, recordSample, type SolarHistory } from "./history.js";
import type { SolarStatus } from "./types.js";

const CERTIFICATE_NAME = "pvs.local";
const LOGIN_USER = "ssm_owner";
const PANEL_READING_MAX_AGE_MS = 30 * 60_000;
const MIN_PANEL_OUTPUT_KW = 0.002;
const PRODUCTION_METER_SUFFIX = "p";

type Variables = Map<string, string>;
type Variable = { name: string; value: string };

export interface SolarReading {
  productionKw: number | null;
  lifetimeKwh: number | null;
  houseMeterKw: number | null;
  houseMeterKwh: number | null;
  panelCount: number;
  activePanels: number;
}

function readNumber(variables: Variables, name: string): number | null {
  const value = Number.parseFloat(variables.get(name) ?? "");
  return Number.isFinite(value) ? value : null;
}

function listDevices(variables: Variables, kind: "meter" | "inverter"): string[] {
  const prefix = `/sys/devices/${kind}/`;
  const devices = new Set<string>();
  for (const name of variables.keys()) {
    if (name.startsWith(prefix)) devices.add(prefix + name.slice(prefix.length).split("/")[0]);
  }
  return [...devices];
}

// After a restart at night the monitor knows no panels, and it answers a query without matches with 400.
export function emptyIfNoMatches(err: unknown): Variable[] {
  if (err instanceof HttpStatusError && err.status === 400) return [];
  throw err;
}

export function parseReading(variables: Variables, nowMs: number): SolarReading {
  const houseMeter = listDevices(variables, "meter").find(
    (meter) => !variables.get(`${meter}/prodMdlNm`)?.endsWith(PRODUCTION_METER_SUFFIX),
  );
  const panels = listDevices(variables, "inverter");
  const activePanels = panels.filter((panel) => {
    const measuredMs = Date.parse(variables.get(`${panel}/msmtEps`) ?? "");
    const outputKw = readNumber(variables, `${panel}/p3phsumKw`) ?? 0;
    return nowMs - measuredMs < PANEL_READING_MAX_AGE_MS && outputKw >= MIN_PANEL_OUTPUT_KW;
  });
  const productionKw = readNumber(variables, "/sys/livedata/pv_p");

  return {
    productionKw: productionKw === null ? null : Math.max(0, productionKw),
    lifetimeKwh: readNumber(variables, "/sys/livedata/pv_en"),
    houseMeterKw: houseMeter ? readNumber(variables, `${houseMeter}/p3phsumKw`) : null,
    houseMeterKwh: houseMeter ? readNumber(variables, `${houseMeter}/netLtea3phsumKwh`) : null,
    panelCount: panels.length,
    activePanels: activePanels.length,
  };
}

export interface SolarSettings {
  url: string;
  password: string;
}

export class SolarMonitor {
  private session?: string;
  private reading?: SolarReading;
  private updatedAt?: string;
  private error?: string;
  private history: SolarHistory;

  constructor(
    private readonly settings: SolarSettings,
    private readonly store: Store<SolarHistory>,
    private readonly log: Logger,
  ) {
    this.history = store.read() ?? { days: [], samples: [] };
  }

  getStatus(): SolarStatus {
    return {
      online: Boolean(this.reading) && !this.error,
      error: this.error,
      productionKw: this.reading?.productionKw ?? null,
      todayKwh: energyOn(this.history.days, localDate(new Date())),
      lifetimeKwh: this.reading?.lifetimeKwh ?? null,
      panelCount: this.reading?.panelCount ?? 0,
      activePanels: this.reading?.activePanels ?? 0,
      updatedAt: this.updatedAt,
    };
  }

  async poll(): Promise<void> {
    try {
      const reading = parseReading(await this.fetchVariables(), Date.now());
      this.reading = reading;
      this.updatedAt = new Date().toISOString();
      this.error = undefined;
      this.record(reading, this.updatedAt);
    } catch (err) {
      this.error = errorMessage(err);
      this.log.warn(`reading failed: ${this.error}`);
    }
  }

  private record(reading: SolarReading, at: string): void {
    const { days, samples } = this.history;
    this.history = {
      days:
        reading.lifetimeKwh === null
          ? days
          : recordDay(days, localDate(new Date(at)), reading.lifetimeKwh),
      samples: recordSample(samples, {
        at,
        productionKw: reading.productionKw,
        productionKwh: reading.lifetimeKwh,
        houseMeterKw: reading.houseMeterKw,
        houseMeterKwh: reading.houseMeterKwh,
      }),
    };
    this.store.write(this.history);
  }

  private async fetchVariables(): Promise<Variables> {
    const found = [
      ...(await this.query("livedata")),
      ...(await this.query("meter")),
      ...(await this.query("inverter").catch(emptyIfNoMatches)),
    ];
    return new Map(found.map(({ name, value }) => [name, value]));
  }

  private async query(match: string): Promise<Variable[]> {
    const request = async () => {
      this.session ??= await this.login();
      const response = await getLocalJson<{ values: Variable[] }>(
        new URL(`/vars?match=${match}`, this.settings.url),
        { certificateName: CERTIFICATE_NAME, headers: { Cookie: `session=${this.session}` } },
      );
      return response.values;
    };
    try {
      return await request();
    } catch (err) {
      const sessionExpired = err instanceof HttpStatusError && [401, 403].includes(err.status);
      if (!sessionExpired) throw err;
      this.session = undefined;
      return request();
    }
  }

  private async login(): Promise<string> {
    const credentials = Buffer.from(`${LOGIN_USER}:${this.settings.password}`).toString("base64");
    const { session } = await getLocalJson<{ session: string }>(
      new URL("/auth?login", this.settings.url),
      { certificateName: CERTIFICATE_NAME, headers: { Authorization: `basic ${credentials}` } },
    );
    return session;
  }
}
