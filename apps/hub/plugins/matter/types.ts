export interface BlindsStatus {
  id: string;
  name: string;
  online: boolean;
  /** 0 is fully closed, 100 is fully open, as in the Alexa app. */
  openPercent: number | null;
  targetPercent: number | null;
  moving: boolean;
  batteryPercent: number | null;
  updatedAt?: string;
  error?: string;
}

export interface ScheduledMove {
  /** Local time on the hub, `HH:MM`. */
  at: string;
  openPercent: number;
}

export interface BlindsSchedule {
  enabled: boolean;
  moves: ScheduledMove[];
}

export interface NextMove {
  at: string;
  openPercent: number;
}

export interface ScheduledBlinds extends BlindsStatus {
  schedule: BlindsSchedule;
  nextMove: NextMove | null;
}

export interface MatterOverview {
  blinds: ScheduledBlinds[];
}

export type BlindsCommand =
  { action: "open" | "close" | "stop" } | { action: "position"; openPercent: number };
