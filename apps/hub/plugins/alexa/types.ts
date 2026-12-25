export interface AlexaDevice {
  serialNumber: string;
  name: string;
  family: string;
  online: boolean;
}

export type LightColor =
  "red" | "orange" | "yellow" | "green" | "cyan" | "blue" | "purple" | "magenta" | "pink";

export type LightWhite = "warm_white" | "soft_white" | "white" | "daylight_white" | "cool_white";

export interface LightFeatures {
  brightness: boolean;
  color: boolean;
  white: boolean;
}

export interface LightState {
  brightness: number | null;
  color: LightColor | null;
  white: LightWhite | null;
}

export type LightSetting =
  | { action: "setBrightness"; brightness: number }
  | { action: "setColor"; color: LightColor }
  | { action: "setColorTemperature"; white: LightWhite };

export interface SmarthomeEntity {
  id: string;
  name: string;
  description: string;
  provider?: string;
  controllable: boolean;
  light?: LightFeatures;
}

export type SmarthomeActionRequest = { entityId: string } & (
  { action: "turnOn" | "turnOff" } | LightSetting
);

export interface SmarthomeActionResponse {
  light?: LightState;
}

export interface AlexaOverview {
  defaultDevice: string;
  devices: AlexaDevice[];
  smarthome: SmarthomeEntity[];
}
