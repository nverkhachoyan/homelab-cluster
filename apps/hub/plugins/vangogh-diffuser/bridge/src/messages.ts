export type DiffuserAction = "on" | "off" | "burst" | "refresh";

export interface DiffuserCommandRequest {
  id?: string;
  action: DiffuserAction;
  durationSeconds?: number;
}

export interface DiffuserCommandResult {
  id: string;
  action: DiffuserAction;
  ok: boolean;
  error?: string;
}

export interface DiffuserState {
  online: boolean;
  name: string;
  power: boolean | null;
  fan: boolean | null;
  oilPercent: number | null;
  pcbaVersion?: string;
  firmwareVersion?: string;
  burstActive: boolean;
  burstEndsAt?: string | null;
  bridgeHost?: string;
  updatedAt?: string;
  error?: string;
  lastCommand?: DiffuserCommandResult;
}
