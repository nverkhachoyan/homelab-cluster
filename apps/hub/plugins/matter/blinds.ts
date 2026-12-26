import { setTimeout as delay } from "node:timers/promises";
import { errorMessage, type Logger } from "../../server/sdk.js";
import { isUnknownEndpoint, type MatterClient } from "./matter-client.js";
import type { BlindsCommand, BlindsStatus } from "./types.js";

const WINDOW_COVERING = 258;
const ATTEMPTS = 3;
const FOLLOW_INTERVAL_MS = 2_000;
const FOLLOW_LIMIT_MS = 90_000;
const LOW_BATTERY_PERCENT = 15;

const ATTRIBUTES = {
  moving: "258/10",
  target: "258/11",
  position: "258/14",
  battery: "47/12",
} as const;

/** What the server must know about a blind before it accepts commands for it. */
const STRUCTURE = ["29/0", "29/1", "258/65533", "258/65532", "258/65529"];

const COMMAND_NAMES = {
  open: "UpOrOpen",
  close: "DownOrClose",
  stop: "StopMotion",
  position: "GoToLiftPercentage",
} as const satisfies Record<BlindsCommand["action"], string>;

export interface BlindsOptions {
  name: string;
  nodeId: number;
  endpoint: number;
  client: MatterClient;
  log: Logger;
  followIntervalMs?: number;
}

function toNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

/** Matter counts how closed blinds are, in hundredths of a percent. */
function toOpenPercent(value: unknown): number | null {
  const hundredths = toNumber(value);
  return hundredths === null ? null : 100 - Math.round(hundredths / 100);
}

export class Blinds {
  readonly id: string;
  private status: BlindsStatus;
  private latestCommand = 0;

  constructor(private readonly options: BlindsOptions) {
    this.id = `${options.nodeId}-${options.endpoint}`;
    this.status = {
      id: this.id,
      name: options.name,
      online: false,
      openPercent: null,
      targetPercent: null,
      moving: false,
      batteryPercent: null,
    };
  }

  getStatus(): BlindsStatus {
    return { ...this.status };
  }

  getAlerts(): string[] {
    const { name, batteryPercent } = this.status;
    return batteryPercent !== null && batteryPercent <= LOW_BATTERY_PERCENT
      ? [`${name}: the battery is at ${batteryPercent}%.`]
      : [];
  }

  async refresh(): Promise<void> {
    try {
      const values = await this.retry(() => this.read(Object.values(ATTRIBUTES)));
      const position = toOpenPercent(values[this.path(ATTRIBUTES.position)]);
      const battery = toNumber(values[this.path(ATTRIBUTES.battery)]);
      this.status = {
        ...this.status,
        online: true,
        openPercent: position,
        targetPercent: toOpenPercent(values[this.path(ATTRIBUTES.target)]),
        moving: values[this.path(ATTRIBUTES.moving)] !== 0,
        // Matter counts batteries in half percents.
        batteryPercent: battery === null ? this.status.batteryPercent : Math.round(battery / 2),
        updatedAt: new Date().toISOString(),
        error: undefined,
      };
    } catch (err) {
      this.status = { ...this.status, online: false, moving: false, error: errorMessage(err) };
      this.options.log.warn(`reading ${this.options.name} failed: ${this.status.error}`);
    }
  }

  async control(command: BlindsCommand): Promise<BlindsStatus> {
    const id = ++this.latestCommand;
    const isLatest = () => id === this.latestCommand;
    try {
      // Repeating a command is harmless, unless a newer one such as "stop" has replaced it.
      await this.retry(() => this.send(command), isLatest);
    } catch (err) {
      if (isLatest()) throw err;
    }
    if (isLatest()) {
      this.status = { ...this.status, moving: true, error: undefined };
      void this.follow(command, isLatest);
    }
    return this.getStatus();
  }

  stop(): void {
    this.latestCommand += 1;
  }

  /** The blinds do not report movement by themselves, so check on them until they arrive. */
  private async follow(command: BlindsCommand, isLatest: () => boolean): Promise<void> {
    const { followIntervalMs = FOLLOW_INTERVAL_MS } = this.options;
    const deadline = Date.now() + FOLLOW_LIMIT_MS;
    while (Date.now() < deadline) {
      await delay(followIntervalMs);
      if (!isLatest()) return;
      await this.refresh();
      const { online, moving, openPercent, targetPercent } = this.status;
      const arrived = command.action === "stop" || openPercent === targetPercent;
      if (online && !moving && arrived) return;
      this.status.moving = online && Date.now() < deadline;
    }
  }

  private async send(command: BlindsCommand): Promise<void> {
    const { client, nodeId, endpoint } = this.options;
    const invoke = () =>
      client.invoke({
        nodeId,
        endpoint,
        cluster: WINDOW_COVERING,
        name: COMMAND_NAMES[command.action],
        payload:
          command.action === "position"
            ? { liftPercent100thsValue: (100 - command.openPercent) * 100 }
            : undefined,
      });
    try {
      await invoke();
    } catch (err) {
      if (!isUnknownEndpoint(err)) throw err;
      await this.loadStructure();
      await invoke();
    }
  }

  /** On a weak link the server's own full read fails, but single attributes get through. */
  private async loadStructure(): Promise<void> {
    for (const attribute of STRUCTURE) await this.retry(() => this.read([attribute]));
  }

  private read(attributes: string[]): Promise<Record<string, unknown>> {
    return this.options.client.read(
      this.options.nodeId,
      attributes.map((attribute) => this.path(attribute)),
    );
  }

  private path(attribute: string): string {
    return `${this.options.endpoint}/${attribute}`;
  }

  private async retry<T>(task: () => Promise<T>, isWanted = () => true): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await task();
      } catch (err) {
        if (attempt === ATTEMPTS || !isWanted()) throw err;
      }
    }
  }
}
