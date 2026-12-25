import type { Store } from "../../server/sdk.js";
import type { ScentAutomationConfig } from "./types.js";

const DEFAULTS: ScentAutomationConfig = {
  enabled: true,
  burstSeconds: 180,
  cooldownMinutes: 45,
  respectQuietHours: true,
  lastTriggeredAt: null,
  lastTriggerReason: null,
};

export interface ScentTriggerContext {
  automation: ScentAutomationConfig;
  inQuietHours: boolean;
  bridgeOnline: boolean;
  burstPending: boolean;
  nowMs: number;
}

export function findSkipReason(context: ScentTriggerContext): string | null {
  const { automation, inQuietHours, bridgeOnline, burstPending, nowMs } = context;
  if (!automation.enabled) return "auto-scent is disabled";
  if (automation.respectQuietHours && inQuietHours) return "quiet hours";
  if (burstPending) return "a burst is already pending";
  if (automation.lastTriggeredAt) {
    const cooldownEndsMs =
      Date.parse(automation.lastTriggeredAt) + automation.cooldownMinutes * 60_000;
    if (nowMs < cooldownEndsMs) {
      return `cooldown (${Math.ceil((cooldownEndsMs - nowMs) / 60_000)}m left)`;
    }
  }
  if (!bridgeOnline) return "the BLE bridge is offline";
  return null;
}

export type ScentAutomationPatch = Partial<
  Pick<ScentAutomationConfig, "enabled" | "burstSeconds" | "cooldownMinutes" | "respectQuietHours">
>;

export class ScentAutomation {
  private config: ScentAutomationConfig;

  constructor(private readonly store: Store<Partial<ScentAutomationConfig>>) {
    this.config = { ...DEFAULTS, ...store.read() };
  }

  get(): ScentAutomationConfig {
    return { ...this.config };
  }

  update(patch: ScentAutomationPatch): ScentAutomationConfig {
    return this.save({ ...this.config, ...patch });
  }

  recordTrigger(reason: string): void {
    this.save({
      ...this.config,
      lastTriggeredAt: new Date().toISOString(),
      lastTriggerReason: reason,
    });
  }

  private save(next: ScentAutomationConfig): ScentAutomationConfig {
    this.config = next;
    this.store.write(next);
    return this.get();
  }
}
