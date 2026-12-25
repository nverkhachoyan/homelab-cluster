import { DatabaseBackup } from "lucide-react";
import { Badge, Card, formatTimeAgo, pluginApi, usePolling, type PluginUi } from "../../web/sdk";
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

export default { icon: DatabaseBackup, cards: [BackupsCard] } satisfies PluginUi;
