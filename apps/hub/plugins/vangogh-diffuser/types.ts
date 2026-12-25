import type { DiffuserState } from "./bridge/src/messages.js";

export type {
  DiffuserAction,
  DiffuserCommandRequest,
  DiffuserCommandResult,
  DiffuserState,
} from "./bridge/src/messages.js";

export interface ScentAutomationConfig {
  enabled: boolean;
  burstSeconds: number;
  cooldownMinutes: number;
  respectQuietHours: boolean;
  lastTriggeredAt: string | null;
  lastTriggerReason: string | null;
}

export interface DiffuserStatus extends DiffuserState {
  bridgeOnline: boolean;
  isLowOnOil: boolean;
}

export interface DiffuserOverview {
  diffuser: DiffuserStatus;
  automation: ScentAutomationConfig;
}
