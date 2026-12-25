import { errorMessage, type Logger, type MqttClient } from "../../server/sdk.js";
import { findSkipReason, type ScentAutomation } from "./scent-automation.js";
import type {
  DiffuserCommandRequest,
  DiffuserCommandResult,
  DiffuserState,
  DiffuserStatus,
} from "./types.js";

const STATE_TOPIC = "diffuser/vangogh/state";
const COMMAND_TOPIC = "diffuser/vangogh/cmd";
const AVAILABILITY_TOPIC = "diffuser/vangogh/bridge";
const COMMAND_TIMEOUT_MS = 150_000;
const LOW_OIL_PERCENT = 15;

interface PendingCommand {
  resolve(): void;
  reject(err: Error): void;
}

interface DiffuserOptions {
  name: string;
  mqtt: MqttClient;
  automation: ScentAutomation;
  log: Logger;
  inQuietHours(): boolean;
}

export class Diffuser {
  private state: DiffuserState;
  private bridgeOnline = false;
  private burstPending = false;
  private readonly pendingCommands = new Map<string, PendingCommand>();

  constructor(private readonly options: DiffuserOptions) {
    this.state = {
      online: false,
      name: options.name,
      power: null,
      fan: null,
      oilPercent: null,
      burstActive: false,
      burstEndsAt: null,
    };
    options.mqtt.subscribe(AVAILABILITY_TOPIC, ({ payload }) => {
      this.bridgeOnline = payload.toString("utf8") === "online";
      this.options.log.info(`BLE bridge is ${this.bridgeOnline ? "online" : "offline"}`);
    });
    options.mqtt.subscribe(STATE_TOPIC, ({ payload }) => this.handleState(payload));
  }

  getStatus(): DiffuserStatus {
    return {
      ...this.state,
      bridgeOnline: this.bridgeOnline,
      name: this.options.name,
      online: this.bridgeOnline && this.state.online,
      isLowOnOil: this.state.oilPercent !== null && this.state.oilPercent <= LOW_OIL_PERCENT,
    };
  }

  getAlerts(): string[] {
    const { bridgeOnline, isLowOnOil, oilPercent } = this.getStatus();
    return [
      ...(bridgeOnline
        ? []
        : ["The diffuser's Bluetooth bridge is offline, so scent bursts are paused."]),
      ...(isLowOnOil ? [`The diffuser is low on oil (${oilPercent}% left).`] : []),
    ];
  }

  sendCommand(command: DiffuserCommandRequest): string {
    if (!this.bridgeOnline) {
      throw new Error("The BLE bridge is offline");
    }
    const id = command.id ?? crypto.randomUUID();
    this.options.mqtt.publish(COMMAND_TOPIC, { ...command, id });
    this.options.log.info(`sent ${command.action} (${id})`);
    return id;
  }

  async handleHvacStarted(action: "heating" | "cooling"): Promise<void> {
    const automation = this.options.automation.get();
    const skipReason = findSkipReason({
      automation,
      inQuietHours: this.options.inQuietHours(),
      bridgeOnline: this.bridgeOnline,
      burstPending: this.burstPending,
      nowMs: Date.now(),
    });
    if (skipReason) {
      this.options.log.info(`HVAC ${action} started, skipping auto-scent: ${skipReason}`);
      return;
    }

    const { burstSeconds } = automation;
    this.burstPending = true;
    try {
      await this.runCommand({ action: "burst", durationSeconds: burstSeconds });
      this.options.automation.recordTrigger(`HVAC ${action} (${burstSeconds}s burst)`);
      this.options.log.info(`${burstSeconds}s scent burst confirmed for HVAC ${action}`);
    } catch (err) {
      this.options.log.error(`HVAC scent burst failed: ${errorMessage(err)}`);
    } finally {
      this.burstPending = false;
    }
  }

  private async runCommand(command: DiffuserCommandRequest): Promise<void> {
    const id = crypto.randomUUID();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const confirmed = new Promise<void>((resolve, reject) => {
      this.pendingCommands.set(id, { resolve, reject });
      timer = setTimeout(
        () => reject(new Error("The BLE bridge did not confirm the command")),
        COMMAND_TIMEOUT_MS,
      );
    });
    try {
      this.sendCommand({ ...command, id });
      await confirmed;
    } finally {
      clearTimeout(timer);
      this.pendingCommands.delete(id);
    }
  }

  private handleState(payload: Buffer): void {
    let incoming: Partial<DiffuserState>;
    try {
      incoming = JSON.parse(payload.toString("utf8")) as Partial<DiffuserState>;
    } catch (err) {
      this.options.log.warn(`ignored invalid state from MQTT: ${errorMessage(err)}`);
      return;
    }
    this.state = { ...this.state, ...incoming, error: incoming.error };
    if (incoming.lastCommand) this.settleCommand(incoming.lastCommand);
  }

  private settleCommand(result: DiffuserCommandResult): void {
    const pending = this.pendingCommands.get(result.id);
    if (!pending) return;
    if (result.ok) {
      pending.resolve();
    } else {
      pending.reject(new Error(result.error ?? "The diffuser command failed"));
    }
  }
}
