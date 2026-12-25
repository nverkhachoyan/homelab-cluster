import { errorMessage, getLocalJson, type Logger } from "../../server/sdk.js";
import type { BackupStatus, VmBackup } from "./types.js";

const HOUR_MS = 60 * 60_000;

export interface Snapshot {
  "backup-id": string;
  "backup-time": number;
  comment?: string;
  size?: number | null;
  verification?: { state: string };
}

export interface BackupSettings {
  url: string;
  datastore: string;
  tokenId: string;
  tokenSecret: string;
  certificateName: string;
  staleAfterHours: number;
}

export function summarizeSnapshots(
  snapshots: Snapshot[],
  staleAfterHours: number,
  nowMs: number,
): VmBackup[] {
  const finished = snapshots.filter((snapshot) => snapshot.size);
  const byVm = Map.groupBy(finished, (snapshot) => snapshot["backup-id"]);
  return [...byVm]
    .map(([id, group]) => {
      const latest = group.reduce((a, b) => (b["backup-time"] > a["backup-time"] ? b : a));
      const latestMs = latest["backup-time"] * 1000;
      return {
        id,
        name: latest.comment || `VM ${id}`,
        count: group.length,
        latestAt: new Date(latestMs).toISOString(),
        stale: nowMs - latestMs > staleAfterHours * HOUR_MS,
        failedVerification: group.some((snapshot) => snapshot.verification?.state === "failed"),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export class BackupServer {
  private snapshots?: Snapshot[];
  private usage?: { used: number; total: number };
  private error?: string;

  constructor(
    private readonly settings: BackupSettings,
    private readonly log: Logger,
  ) {}

  getStatus(): BackupStatus {
    return {
      online: Boolean(this.snapshots) && !this.error,
      error: this.error,
      vms: summarizeSnapshots(this.snapshots ?? [], this.settings.staleAfterHours, Date.now()),
      usedBytes: this.usage?.used ?? null,
      totalBytes: this.usage?.total ?? null,
    };
  }

  getAlerts(): string[] {
    const { vms } = this.getStatus();
    const stale = vms.filter((vm) => vm.stale).map((vm) => vm.name);
    const damaged = vms.filter((vm) => vm.failedVerification).map((vm) => vm.name);
    return [
      ...(stale.length > 0 ? [`No recent backup of ${stale.join(", ")}.`] : []),
      ...(damaged.length > 0 ? [`A backup of ${damaged.join(", ")} is damaged.`] : []),
    ];
  }

  async poll(): Promise<void> {
    try {
      const [snapshots, usage] = await Promise.all([
        this.query<Snapshot[]>("snapshots"),
        this.query<{ used: number; total: number }>("status"),
      ]);
      this.snapshots = snapshots;
      this.usage = usage;
      this.error = undefined;
    } catch (err) {
      this.error = errorMessage(err);
      this.log.warn(`status failed: ${this.error}`);
    }
  }

  private async query<T>(resource: string): Promise<T> {
    const { url, datastore, tokenId, tokenSecret, certificateName } = this.settings;
    const { data } = await getLocalJson<{ data: T }>(
      new URL(`/api2/json/admin/datastore/${encodeURIComponent(datastore)}/${resource}`, url),
      {
        certificateName,
        headers: { Authorization: `PBSAPIToken=${tokenId}:${tokenSecret}` },
      },
    );
    return data;
  }
}
