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

export interface LightStatus {
  id: string;
  name: string;
  online: boolean;
  on: boolean;
  /** 1 to 100, or null when the light cannot be dimmed. */
  brightness: number | null;
  hasColor: boolean;
  /** 0 to 360 while the light shows a color. */
  hue: number | null;
  /** Set while the light shows a white tone. */
  kelvin: number | null;
  kelvinRange: { min: number; max: number } | null;
  updatedAt?: string;
  error?: string;
}

export type LightCommand =
  | { action: "on" | "off" }
  | { action: "brightness"; brightness: number }
  | { action: "color"; hue: number }
  | { action: "white"; kelvin: number };

export interface MatterOverview {
  blinds: ScheduledBlinds[];
  lights: LightStatus[];
}

export type BlindsCommand =
  { action: "open" | "close" | "stop" } | { action: "position"; openPercent: number };
