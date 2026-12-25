export type HvacMode = "off" | "heat" | "cool" | "auto";
export type HvacAction = "idle" | "heating" | "cooling";

export interface ThermostatStatus {
  online: boolean;
  name: string;
  currentTempF: number | null;
  targetTempF: number | null;
  mode: HvacMode;
  action: HvacAction;
  updatedAt?: string;
  error?: string;
}

export type ThermostatChangeSource = "hub" | "external";

export type ThermostatEvent = { at: string } & (
  | { kind: "mode"; from: HvacMode; to: HvacMode; source: ThermostatChangeSource }
  | { kind: "target"; from: number; to: number; source: ThermostatChangeSource }
  | {
      kind: "action";
      from: HvacAction;
      to: HvacAction;
      currentTempF: number | null;
      ranSeconds: number | null;
    }
);

export interface ThermostatHistoryResponse {
  events: ThermostatEvent[];
}

export interface ThermostatControlRequest {
  mode?: HvacMode;
  targetTempF?: number;
}
