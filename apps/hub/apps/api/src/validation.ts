import type {
  DiffuserAction,
  DiffuserCommandRequest,
  HvacMode,
  LightColor,
  LightWhite,
  SmarthomeActionRequest,
  ThermostatControlRequest,
} from "@hub/shared";
import { LIGHT_COLORS, LIGHT_WHITES } from "./lights.js";

const HVAC_MODES: readonly HvacMode[] = ["off", "heat", "cool", "auto"];
const DIFFUSER_ACTIONS: readonly DiffuserAction[] = ["on", "off", "burst", "refresh"];

export class ValidationError extends Error {}

function asObject(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError("body must be a JSON object");
  }
  return body as Record<string, unknown>;
}

function optionalNumber(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ValidationError(`${name} must be a number`);
  }
  return value;
}

export function parseThermostatRequest(body: unknown): ThermostatControlRequest {
  const { mode, targetTempF } = asObject(body);
  if (mode === undefined && targetTempF === undefined) {
    throw new ValidationError("mode or targetTempF is required");
  }
  if (mode !== undefined && !HVAC_MODES.includes(mode as HvacMode)) {
    throw new ValidationError(`mode must be one of: ${HVAC_MODES.join(", ")}`);
  }
  return {
    mode: mode as HvacMode | undefined,
    targetTempF: optionalNumber(targetTempF, "targetTempF"),
  };
}

export function parseDiffuserCommand(body: unknown): DiffuserCommandRequest {
  const { action, durationSeconds } = asObject(body);
  if (!DIFFUSER_ACTIONS.includes(action as DiffuserAction)) {
    throw new ValidationError(`action must be one of: ${DIFFUSER_ACTIONS.join(", ")}`);
  }
  return {
    action: action as DiffuserAction,
    durationSeconds: optionalNumber(durationSeconds, "durationSeconds"),
  };
}

export function parseSmarthomeAction(body: unknown): SmarthomeActionRequest {
  const { entityId, action, brightness, color, white } = asObject(body);
  if (typeof entityId !== "string" || !entityId.trim()) {
    throw new ValidationError("entityId is required");
  }
  switch (action) {
    case "turnOn":
    case "turnOff":
      return { entityId, action };
    case "setBrightness": {
      const value = optionalNumber(brightness, "brightness");
      if (value === undefined || value < 1 || value > 100) {
        throw new ValidationError("brightness must be between 1 and 100");
      }
      return { entityId, action, brightness: Math.round(value) };
    }
    case "setColor":
      if (!LIGHT_COLORS.includes(color as LightColor)) {
        throw new ValidationError(`color must be one of: ${LIGHT_COLORS.join(", ")}`);
      }
      return { entityId, action, color: color as LightColor };
    case "setColorTemperature":
      if (!LIGHT_WHITES.includes(white as LightWhite)) {
        throw new ValidationError(`white must be one of: ${LIGHT_WHITES.join(", ")}`);
      }
      return { entityId, action, white: white as LightWhite };
    default:
      throw new ValidationError(
        "action must be one of: turnOn, turnOff, setBrightness, setColor, setColorTemperature",
      );
  }
}
