import type { ScentAutomationConfig } from "@hub/shared";
import { readJsonFile, writeJsonFile } from "./json-file.js";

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

function clampInteger(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export class ScentAutomationStore {
  private automation: ScentAutomationConfig;

  constructor(private readonly file: string) {
    this.automation = { ...DEFAULTS, ...readJsonFile<Partial<ScentAutomationConfig>>(file) };
  }

  get(): ScentAutomationConfig {
    return { ...this.automation };
  }

  update(patch: Partial<ScentAutomationConfig>): ScentAutomationConfig {
    const current = this.automation;
    return this.save({
      ...current,
      enabled: typeof patch.enabled === "boolean" ? patch.enabled : current.enabled,
      respectQuietHours:
        typeof patch.respectQuietHours === "boolean"
          ? patch.respectQuietHours
          : current.respectQuietHours,
      burstSeconds: clampInteger(patch.burstSeconds, 30, 1800, current.burstSeconds),
      cooldownMinutes: clampInteger(patch.cooldownMinutes, 5, 720, current.cooldownMinutes),
    });
  }

  recordTrigger(reason: string): void {
    this.save({
      ...this.automation,
      lastTriggeredAt: new Date().toISOString(),
      lastTriggerReason: reason,
    });
  }

  private save(next: ScentAutomationConfig): ScentAutomationConfig {
    this.automation = next;
    writeJsonFile(this.file, next);
    return this.get();
  }
}
