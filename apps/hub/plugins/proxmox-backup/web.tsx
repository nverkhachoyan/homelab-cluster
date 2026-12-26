import { DatabaseBackup } from "lucide-react";
import {
  Badge,
  Card,
  formatTimeAgo,
  pluginApi,
  Tile,
  usePolling,
  type PluginUi,
} from "../../web/sdk";
import type { BackupStatus, VmBackup } from "./types.js";

function VmBadge({ vm }: { vm: VmBackup }) {
  if (vm.failedVerification) return <Badge tone="err">Damaged</Badge>;
  return vm.stale ? <Badge tone="warn">Overdue</Badge> : <Badge tone="ok">Backed up</Badge>;
}

function describeUsage({ usedBytes, totalBytes }: BackupStatus): string | null {
  if (usedBytes === null || !totalBytes) return null;
  const toGb = (bytes: number) => Math.round(bytes / 1e9);
  return `${toGb(usedBytes)} of ${toGb(totalBytes)} GB used`;
}

const getStatus = () => pluginApi("proxmox-backup").get<BackupStatus>("status");

function BackupsCard() {
  const { data, error } = usePolling(getStatus, 60_000);
  const usage = data && describeUsage(data);

  return (
    <Card
      icon={DatabaseBackup}
      title="Backups"
      error={error ?? data?.error}
      action={usage && <Badge tone="muted">{usage}</Badge>}
    >
      {data && data.vms.length > 0 ? (
        <div className="feed-list">
          {data.vms.map((vm) => (
            <div key={vm.id} className="feed-item">
              <div className="feed-main">
                <span className="feed-text">{vm.name}</span>
                <span className="feed-meta">
                  {formatTimeAgo(vm.latestAt)} · {vm.count} saved
                </span>
              </div>
              <VmBadge vm={vm} />
            </div>
          ))}
        </div>
      ) : (
        !error && !data?.error && <p className="empty">No finished backups yet.</p>
      )}
    </Card>
  );
}

function BackupsTile() {
  const { data } = usePolling(getStatus, 60_000);
  const vms = data?.vms ?? [];
  const damaged = vms.filter((vm) => vm.failedVerification).length;
  const overdue = vms.filter((vm) => vm.stale).length;
  const latest = vms
    .map((vm) => vm.latestAt)
    .sort()
    .at(-1);

  const summarize = (): Pick<Parameters<typeof Tile>[0], "value" | "tone"> => {
    if (!data) return { value: "—" };
    if (!data.online) return { value: "Offline", tone: "err" };
    if (damaged) return { value: `${damaged} damaged`, tone: "err" };
    if (overdue) return { value: `${overdue} overdue`, tone: "warn" };
    return { value: vms.length > 0 ? "Up to date" : "None yet" };
  };
  return (
    <Tile
      icon={DatabaseBackup}
      label="Backups"
      detail={latest && `Latest ${formatTimeAgo(latest)}`}
      {...summarize()}
    />
  );
}

export default {
  icon: DatabaseBackup,
  section: "system",
  cards: [BackupsCard],
  tiles: [BackupsTile],
} satisfies PluginUi;
