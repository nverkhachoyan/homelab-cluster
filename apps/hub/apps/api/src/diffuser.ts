import type {
  DiffuserCommandRequest,
  DiffuserCommandResult,
  DiffuserStatus,
  ScentAutomationConfig,
} from "@hub/shared";
import type { Config } from "./config.js";
import { errorMessage } from "./errors.js";
import type { MqttBridge } from "./mqtt.js";
import { isInQuietHours } from "./quiet-hours.js";
import { ScentAutomationStore, findSkipReason } from "./scent-automation.js";

const STATE_TOPIC = "diffuser/vangogh/state";
const COMMAND_TOPIC = "diffuser/vangogh/cmd";
const AVAILABILITY_TOPIC = "diffuser/vangogh/bridge";
const COMMAND_TIMEOUT_MS = 150_000;

interface PendingCommand {
  resolve(): void;
  reject(err: Error): void;
}

export class DiffuserService {
  private state: Omit<DiffuserStatus, "bridgeOnline">;
  private bridgeOnline = false;
  private burstPending = false;
  private readonly automation: ScentAutomationStore;
  private readonly pendingCommands = new Map<string, PendingCommand>();

  constructor(
    private readonly config: Config,
    private readonly mqtt: Pick<MqttBridge, "subscribe" | "publish">,
  ) {
    this.state = {
      online: false,
      name: "Vangogh 2.0",
      mac: config.diffuserMac,
      power: null,
      fan: null,
      oilPercent: null,
      burstActive: false,
      burstEndsAt: null,
    };
    this.automation = new ScentAutomationStore(config.scentAutomationFile);
  }

  start(): void {
    this.mqtt.subscribe(AVAILABILITY_TOPIC, ({ payload }) => {
      this.bridgeOnline = payload.toString("utf8") === "online";
      console.log(`[diffuser] BLE bridge is ${this.bridgeOnline ? "online" : "offline"}`);
    });
    this.mqtt.subscribe(STATE_TOPIC, ({ payload }) => this.handleState(payload));
  }

  getStatus(): DiffuserStatus {
    return {
      ...this.state,
      bridgeOnline: this.bridgeOnline,
      online: this.bridgeOnline && this.state.online,
    };
  }

  getAutomation(): ScentAutomationConfig {
    return this.automation.get();
  }

  updateAutomation(patch: Partial<ScentAutomationConfig>): ScentAutomationConfig {
    return this.automation.update(patch);
  }

  sendCommand(command: DiffuserCommandRequest): string {
    if (!this.bridgeOnline) {
      throw new Error("The BLE bridge is offline");
    }
    const id = command.id ?? crypto.randomUUID();
    this.mqtt.publish(COMMAND_TOPIC, { ...command, id });
    console.log(`[diffuser] sent ${command.action} (${id})`);
    return id;
  }

  async handleHvacActivated(action: "heating" | "cooling"): Promise<void> {
    const automation = this.automation.get();
    const skipReason = findSkipReason({
      automation,
      inQuietHours: isInQuietHours(this.config.quietHours),
      bridgeOnline: this.bridgeOnline,
      burstPending: this.burstPending,
      nowMs: Date.now(),
    });
    if (skipReason) {
      console.log(`[diffuser] HVAC ${action} started, skipping auto-scent: ${skipReason}`);
      return;
    }

    const { burstSeconds } = automation;
    this.burstPending = true;
    try {
      await this.runCommand({ action: "burst", durationSeconds: burstSeconds });
      this.automation.recordTrigger(`HVAC ${action} (${burstSeconds}s burst)`);
      console.log(`[diffuser] ${burstSeconds}s scent burst confirmed for HVAC ${action}`);
    } catch (err) {
      console.error(`[diffuser] HVAC scent burst failed: ${errorMessage(err)}`);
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
    let incoming: Partial<DiffuserStatus>;
    try {
      incoming = JSON.parse(payload.toString("utf8")) as Partial<DiffuserStatus>;
    } catch (err) {
      console.warn("[diffuser] invalid state JSON from MQTT:", err);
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
