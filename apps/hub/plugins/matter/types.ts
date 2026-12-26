export interface BlindsStatus {
  id: string;
  name: string;
  online: boolean;
  /** 0 is fully open, 100 is fully closed. */
  closedPercent: number | null;
  targetPercent: number | null;
  moving: boolean;
  batteryPercent: number | null;
  updatedAt?: string;
  error?: string;
}

export interface NextMove {
  at: string;
  closedPercent: number;
}

export interface ScheduledBlinds extends BlindsStatus {
  nextMove: NextMove | null;
}

export interface MatterOverview {
  blinds: ScheduledBlinds[];
}

export type BlindsCommand =
  { action: "open" | "close" | "stop" } | { action: "position"; closedPercent: number };
