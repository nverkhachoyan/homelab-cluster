import type { Logger, Store } from "../../server/sdk.js";
import type { ThermostatControlRequest, ThermostatEvent, ThermostatStatus } from "./types.js";

const MAX_EVENTS = 500;
const HUB_REQUEST_WINDOW_MS = 30_000;

export type ThermostatState = Pick<
  ThermostatStatus,
  "mode" | "targetTempF" | "action" | "currentTempF"
>;

export interface HubRequest extends ThermostatControlRequest {
  sentAtMs: number;
}

function isFromHub(
  request: HubRequest | undefined,
  setting: "mode" | "targetTempF",
  value: string | number,
  nowMs: number,
): boolean {
  if (!request || nowMs - request.sentAtMs > HUB_REQUEST_WINDOW_MS) return false;
  // The thermostat keeps a separate target per mode, so a mode change also moves the target.
  if (request[setting] === undefined) return request.mode !== undefined;
  return request[setting] === value;
}

function runSeconds(
  events: ThermostatEvent[],
  action: ThermostatState["action"],
  nowMs: number,
): number | null {
  const start = events.findLast((event) => event.kind === "action");
  if (start?.kind !== "action" || start.to !== action) return null;
  return Math.round((nowMs - Date.parse(start.at)) / 1000);
}

export function detectEvents(
  previous: ThermostatState,
  next: ThermostatState,
  history: ThermostatEvent[],
  request: HubRequest | undefined,
  nowMs: number,
): ThermostatEvent[] {
  const at = new Date(nowMs).toISOString();
  const source = (setting: "mode" | "targetTempF", value: string | number) =>
    isFromHub(request, setting, value, nowMs) ? "hub" : "external";
  const events: ThermostatEvent[] = [];

  if (previous.mode !== next.mode) {
    events.push({
      at,
      kind: "mode",
      from: previous.mode,
      to: next.mode,
      source: source("mode", next.mode),
    });
  }
  if (
    previous.targetTempF !== null &&
    next.targetTempF !== null &&
    previous.targetTempF !== next.targetTempF
  ) {
    events.push({
      at,
      kind: "target",
      from: previous.targetTempF,
      to: next.targetTempF,
      source: source("targetTempF", next.targetTempF),
    });
  }
  if (previous.action !== next.action) {
    events.push({
      at,
      kind: "action",
      from: previous.action,
      to: next.action,
      currentTempF: next.currentTempF,
      ranSeconds: previous.action === "idle" ? null : runSeconds(history, previous.action, nowMs),
    });
  }
  return events;
}

export class ThermostatHistory {
  private events: ThermostatEvent[];
  private request?: HubRequest;

  constructor(
    private readonly store: Store<ThermostatEvent[]>,
    private readonly log: Logger,
  ) {
    this.events = store.read() ?? [];
  }

  list(limit: number): ThermostatEvent[] {
    return this.events.slice(-limit).reverse();
  }

  noteHubRequest(request: ThermostatControlRequest): void {
    this.request = { ...request, sentAtMs: Date.now() };
  }

  record(previous: ThermostatState, next: ThermostatState): void {
    const added = detectEvents(previous, next, this.events, this.request, Date.now());
    if (added.length === 0) return;
    for (const event of added) {
      const source = event.kind === "action" ? "" : ` (${event.source})`;
      this.log.info(`${event.kind} ${event.from} -> ${event.to}${source}`);
    }
    this.events = [...this.events, ...added].slice(-MAX_EVENTS);
    this.store.write(this.events);
  }
}
