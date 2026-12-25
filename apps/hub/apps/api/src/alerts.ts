import type { BackupStatus, DiffuserStatus, HubAlert } from "@hub/shared";
import type { BackupService } from "./backups.js";
import type { Config } from "./config.js";
import type { DiffuserService } from "./diffuser.js";
import { readJsonFile, writeJsonFile } from "./json-file.js";
import type { Notifier } from "./notifier.js";
import { isInQuietHours } from "./quiet-hours.js";

const LOW_OIL_PERCENT = 15;
const REFILLED_OIL_PERCENT = 25;
const CHECK_INTERVAL_MS = 5 * 60_000;

export function findAlerts(diffuser: DiffuserStatus, backups: BackupStatus): HubAlert[] {
  const alerts: HubAlert[] = [];
  if (!diffuser.bridgeOnline) {
    alerts.push({
      kind: "bridge-offline",
      message: "The diffuser's Bluetooth bridge is offline, so scent bursts are paused.",
    });
  }
  if (diffuser.oilPercent !== null && diffuser.oilPercent <= LOW_OIL_PERCENT) {
    alerts.push({
      kind: "low-oil",
      message: `The diffuser is low on oil (${diffuser.oilPercent}% left).`,
    });
  }
  const stale = backups.vms.filter((vm) => vm.stale).map((vm) => vm.name);
  if (stale.length > 0) {
    alerts.push({ kind: "backup", message: `No recent backup of ${stale.join(", ")}.` });
  }
  const damaged = backups.vms.filter((vm) => vm.failedVerification).map((vm) => vm.name);
  if (damaged.length > 0) {
    alerts.push({ kind: "backup", message: `A backup of ${damaged.join(", ")} is damaged.` });
  }
  return alerts;
}

export class AlertService {
  private timer?: ReturnType<typeof setInterval>;
  private lowOilAnnounced: boolean;

  constructor(
    private readonly config: Config,
    private readonly diffuser: Pick<DiffuserService, "getStatus">,
    private readonly backups: Pick<BackupService, "getStatus">,
    private readonly notifier: Pick<Notifier, "send">,
  ) {
    const saved = readJsonFile<{ lowOilAnnounced?: boolean }>(config.alertStateFile);
    this.lowOilAnnounced = saved?.lowOilAnnounced ?? false;
  }

  start(): void {
    this.timer = setInterval(() => void this.checkOil(), CHECK_INTERVAL_MS);
  }

  stop(): void {
    clearInterval(this.timer);
  }

  getAlerts(): HubAlert[] {
    return findAlerts(this.diffuser.getStatus(), this.backups.getStatus());
  }

  async checkOil(): Promise<void> {
    const { oilPercent } = this.diffuser.getStatus();
    if (this.lowOilAnnounced && oilPercent !== null && oilPercent >= REFILLED_OIL_PERCENT) {
      this.saveLowOilAnnounced(false);
    }
    const alert = this.getAlerts().find((a) => a.kind === "low-oil");
    if (!alert || this.lowOilAnnounced || isInQuietHours(this.config.quietHours)) return;
    try {
      await this.notifier.send({ mode: "speak", message: alert.message, source: "alert" });
      this.saveLowOilAnnounced(true);
    } catch {
      console.warn("[alerts] low-oil announcement failed, will retry");
    }
  }

  private saveLowOilAnnounced(value: boolean): void {
    this.lowOilAnnounced = value;
    writeJsonFile(this.config.alertStateFile, { lowOilAnnounced: value });
  }
}
