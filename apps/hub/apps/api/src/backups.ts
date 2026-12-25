import type { BackupStatus, VmBackup } from "@hub/shared";
import type { Config } from "./config.js";
import { errorMessage } from "./errors.js";
import { getLocalJson } from "./local-https.js";

const CERTIFICATE_NAME = "athena.lan";
const DATASTORE_PATH = "/api2/json/admin/datastore/main";
const POLL_INTERVAL_MS = 10 * 60_000;
const STALE_AFTER_MS = 36 * 60 * 60_000;

export interface Snapshot {
  "backup-id": string;
  "backup-time": number;
  comment?: string;
  size?: number | null;
  verification?: { state: string };
}

export function summarizeSnapshots(snapshots: Snapshot[], nowMs: number): VmBackup[] {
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
        stale: nowMs - latestMs > STALE_AFTER_MS,
        failedVerification: group.some((snapshot) => snapshot.verification?.state === "failed"),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export class BackupService {
  private timer?: ReturnType<typeof setInterval>;
  private snapshots?: Snapshot[];
  private usage?: { used: number; total: number };
  private error?: string;

  constructor(private readonly config: Config) {}

  private get configured(): boolean {
    return Boolean(this.config.backupUrl && this.config.backupToken);
  }

  start(): void {
    if (!this.configured) return;
    void this.poll();
    this.timer = setInterval(() => void this.poll(), POLL_INTERVAL_MS);
  }

  stop(): void {
    clearInterval(this.timer);
  }

  getStatus(): BackupStatus {
    return {
      configured: this.configured,
      online: Boolean(this.snapshots) && !this.error,
      error: this.error,
      vms: summarizeSnapshots(this.snapshots ?? [], Date.now()),
      usedBytes: this.usage?.used ?? null,
      totalBytes: this.usage?.total ?? null,
    };
  }

  private async poll(): Promise<void> {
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
      console.warn(`[backups] status failed: ${this.error}`);
    }
  }

  private async query<T>(resource: string): Promise<T> {
    const { data } = await getLocalJson<{ data: T }>(
      new URL(`${DATASTORE_PATH}/${resource}`, this.config.backupUrl),
      {
        certificateName: CERTIFICATE_NAME,
        headers: { Authorization: `PBSAPIToken=hub@pbs!hub:${this.config.backupToken}` },
      },
    );
    return data;
  }
}
