import type {
  LightColor,
  LightFeatures,
  LightState,
  LightWhite,
  SmarthomeActionRequest,
} from "@hub/shared";

export const LIGHT_COLORS: readonly LightColor[] = [
  "red",
  "orange",
  "yellow",
  "green",
  "cyan",
  "blue",
  "purple",
  "magenta",
  "pink",
];

const WHITE_KELVIN: Record<LightWhite, number> = {
  warm_white: 2200,
  soft_white: 2700,
  white: 4000,
  daylight_white: 5500,
  cool_white: 7000,
};

export interface SmarthomeResponse {
  message?: string;
  errors?: Array<{ code?: string; message?: string | null }>;
  deviceStates?: Array<{ capabilityStates?: string[] }>;
}

export function findFailure({ message, errors }: SmarthomeResponse): string | undefined {
  if (message) {
    return message.startsWith("Too many requests")
      ? "Alexa is limiting requests, try again in a minute"
      : message;
  }
  const error = errors?.[0];
  if (!error) return undefined;
  if (error.code === "ENDPOINT_UNREACHABLE") return "Alexa can't reach this device";
  return error.message || error.code || "Smarthome action failed";
}

export const LIGHT_WHITES = Object.keys(WHITE_KELVIN) as LightWhite[];

interface CapabilityState {
  namespace: string;
  name: string;
  value: unknown;
}

export function readLightFeatures(operations: string[] = []): LightFeatures | undefined {
  const features: LightFeatures = {
    brightness: operations.includes("setBrightness"),
    color: operations.includes("setColor"),
    white: operations.includes("setColorTemperature"),
  };
  return Object.values(features).some(Boolean) ? features : undefined;
}

function nearestWhite(kelvin: number): LightWhite {
  const distance = (white: LightWhite) => Math.abs(WHITE_KELVIN[white] - kelvin);
  return LIGHT_WHITES.reduce((a, b) => (distance(b) < distance(a) ? b : a));
}

export function parseLightState(capabilityStates: string[]): LightState {
  const states = capabilityStates.map((state) => JSON.parse(state) as CapabilityState);
  const read = (namespace: string, name: string) =>
    states.find((state) => state.namespace === namespace && state.name === name)?.value;

  const brightness = read("Alexa.BrightnessController", "brightness");
  const kelvin = read("Alexa.ColorTemperatureController", "colorTemperatureInKelvin");
  const colorName = (
    read("Alexa.ColorPropertiesController", "colorProperties") as { name?: string } | undefined
  )?.name;

  return {
    brightness: typeof brightness === "number" ? brightness : null,
    color:
      typeof kelvin === "number"
        ? null
        : (LIGHT_COLORS.find((color) => color === colorName) ?? null),
    white: typeof kelvin === "number" ? nearestWhite(kelvin) : null,
  };
}

export function applyLightSetting(
  state: LightState | undefined,
  request: SmarthomeActionRequest,
): LightState | undefined {
  const current = state ?? { brightness: null, color: null, white: null };
  switch (request.action) {
    case "setBrightness":
      return { ...current, brightness: request.brightness };
    case "setColor":
      return { ...current, color: request.color, white: null };
    case "setColorTemperature":
      return { ...current, color: null, white: request.white };
    default:
      return state;
  }
}

export function toAlexaParameters(request: SmarthomeActionRequest): Record<string, unknown> {
  switch (request.action) {
    case "setBrightness":
      return { action: request.action, brightness: String(request.brightness) };
    case "setColor":
      return { action: request.action, colorName: request.color };
    case "setColorTemperature":
      return { action: request.action, colorTemperatureName: request.white };
    default:
      return { action: request.action };
  }
}
