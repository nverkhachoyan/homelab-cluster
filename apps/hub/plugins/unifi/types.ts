export interface NetworkStatus {
  online: boolean;
  error?: string;
  internetUp?: boolean;
  isp?: string | null;
  latencyMs?: number | null;
  internetUptimeSeconds?: number | null;
  downloadBps?: number | null;
  uploadBps?: number | null;
  wifiClients?: number | null;
  wiredClients?: number | null;
  totalClients?: number | null;
  router?: {
    name: string;
    cpuPercent: number | null;
    memoryPercent: number | null;
    uptimeSeconds: number | null;
  };
  speedtest?: { downloadMbps: number; uploadMbps: number; ranAt: string } | null;
}
