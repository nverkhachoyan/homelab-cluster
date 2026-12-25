import { errorMessage, getLocalJson, type Logger } from "../../server/sdk.js";
import type { NetworkStatus } from "./types.js";

const CACHE_TTL_MS = 10_000;

interface HealthSubsystem {
  subsystem: string;
  status?: string;
  num_user?: number;
  num_sta?: number;
  isp_name?: string;
  latency?: number;
  uptime?: number;
  "rx_bytes-r"?: number;
  "tx_bytes-r"?: number;
  xput_down?: number;
  xput_up?: number;
  speedtest_lastrun?: number;
  gw_name?: string;
  "gw_system-stats"?: { cpu?: string; mem?: string; uptime?: string };
}

export interface HealthResponse {
  data?: HealthSubsystem[];
}

function toNumber(value: unknown): number | null {
  const parsed = typeof value === "string" ? Number.parseFloat(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

function bytesToBits(bytes: unknown): number | null {
  const value = toNumber(bytes);
  return value === null ? null : value * 8;
}

export function parseHealth(response: HealthResponse): NetworkStatus {
  const find = (name: string) => response.data?.find((s) => s.subsystem === name);
  const wan = find("wan");
  const internet = find("www");
  if (!wan || !internet) {
    throw new Error("The router returned an unexpected response");
  }
  const system = wan["gw_system-stats"];

  return {
    online: true,
    internetUp: internet.status === "ok",
    isp: wan.isp_name ?? null,
    latencyMs: toNumber(internet.latency),
    internetUptimeSeconds: toNumber(internet.uptime),
    downloadBps: bytesToBits(wan["rx_bytes-r"]),
    uploadBps: bytesToBits(wan["tx_bytes-r"]),
    wifiClients: toNumber(find("wlan")?.num_user),
    wiredClients: toNumber(find("lan")?.num_user),
    totalClients: toNumber(wan.num_sta),
    router: {
      name: wan.gw_name ?? "UniFi router",
      cpuPercent: toNumber(system?.cpu),
      memoryPercent: toNumber(system?.mem),
      uptimeSeconds: toNumber(system?.uptime),
    },
    speedtest: internet.speedtest_lastrun
      ? {
          downloadMbps: internet.xput_down ?? 0,
          uploadMbps: internet.xput_up ?? 0,
          ranAt: new Date(internet.speedtest_lastrun * 1000).toISOString(),
        }
      : null,
  };
}

export interface RouterSettings {
  url: string;
  apiKey: string;
  site: string;
  certificateName: string;
}

export class RouterHealth {
  private cache?: { fetchedAt: number; status: NetworkStatus };

  constructor(
    private readonly settings: RouterSettings,
    private readonly log: Logger,
  ) {}

  async getStatus(): Promise<NetworkStatus> {
    if (this.cache && Date.now() - this.cache.fetchedAt < CACHE_TTL_MS) return this.cache.status;
    try {
      const status = parseHealth(await this.fetchHealth());
      this.cache = { fetchedAt: Date.now(), status };
      return status;
    } catch (err) {
      this.log.warn(`router request failed: ${errorMessage(err)}`);
      return { online: false, error: errorMessage(err) };
    }
  }

  private fetchHealth(): Promise<HealthResponse> {
    const { url, apiKey, site, certificateName } = this.settings;
    return getLocalJson<HealthResponse>(
      new URL(`/proxy/network/api/s/${encodeURIComponent(site)}/stat/health`, url),
      { certificateName, headers: { "X-API-KEY": apiKey } },
    );
  }
}
