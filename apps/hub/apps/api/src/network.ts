import https from "node:https";
import type { NetworkStatus } from "@hub/shared";
import type { Config } from "./config.js";
import { errorMessage } from "./errors.js";

const HEALTH_PATH = "/proxy/network/api/s/default/stat/health";
const ROUTER_CERT_NAME = "unifi.local";
const CACHE_TTL_MS = 10_000;
const TIMEOUT_MS = 5_000;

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
    configured: true,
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

export class NetworkService {
  private cache?: { fetchedAt: number; status: NetworkStatus };

  constructor(private readonly config: Config) {}

  async getStatus(): Promise<NetworkStatus> {
    if (!this.config.unifiUrl || !this.config.unifiApiKey) {
      return { configured: false, online: false };
    }
    if (this.cache && Date.now() - this.cache.fetchedAt < CACHE_TTL_MS) {
      return this.cache.status;
    }
    try {
      const status = parseHealth(await this.fetchHealth());
      this.cache = { fetchedAt: Date.now(), status };
      return status;
    } catch (err) {
      console.warn(`[network] UniFi request failed: ${errorMessage(err)}`);
      return { configured: true, online: false, error: errorMessage(err) };
    }
  }

  private fetchHealth(): Promise<HealthResponse> {
    return new Promise((resolve, reject) => {
      const request = https.get(
        new URL(HEALTH_PATH, this.config.unifiUrl),
        {
          headers: { "X-API-KEY": this.config.unifiApiKey, Accept: "application/json" },
          ca: this.config.unifiCaCert || undefined,
          servername: ROUTER_CERT_NAME,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
        async (response) => {
          try {
            const chunks: Buffer[] = [];
            for await (const chunk of response) chunks.push(chunk as Buffer);
            if (response.statusCode !== 200) {
              throw new Error(`UniFi returned HTTP ${response.statusCode}`);
            }
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")) as HealthResponse);
          } catch (err) {
            reject(err);
          }
        },
      );
      request.on("error", reject);
    });
  }
}
