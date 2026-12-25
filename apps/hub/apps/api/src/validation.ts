import type {
  DiffuserAction,
  DiffuserCommandRequest,
  HvacMode,
  ThermostatControlRequest,
} from "@hub/shared";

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
