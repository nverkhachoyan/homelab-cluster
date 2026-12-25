import fs from "node:fs";
import path from "node:path";
import type {
  DiffuserCommandRequest,
  DiffuserStatus,
  ScentAutomationConfig,
} from "@hub/shared";
import type { Config } from "./config.js";
import type { MqttBridge } from "./mqtt.js";
import { isInQuietHours } from "./quiet-hours.js";

const STATE_TOPIC = "diffuser/vangogh/state";
const CMD_TOPIC = "diffuser/vangogh/cmd";

const DEFAULT_AUTOMATION: ScentAutomationConfig = {
  enabled: true,
  burstSeconds: 180,
  cooldownMinutes: 45,
  respectQuietHours: true,
  lastTriggeredAt: null,
  lastTriggerReason: null,
};

export class DiffuserService {
  private diffuser: DiffuserStatus;
  private automation: ScentAutomationConfig;

  constructor(
    private readonly config: Config,
    private readonly mqtt: MqttBridge,
  ) {
    this.diffuser = {
      online: false,
      name: "Vangogh 2.0",
      mac: config.diffuserMac,
      power: null,
      fan: null,
      oilPercent: null,
      burstActive: false,
      burstEndsAt: null,
    };
    this.automation = this.loadAutomation();
  }

  start(): void {
    this.mqtt.onTopic(STATE_TOPIC, (raw) => {
      try {
        const parsed = JSON.parse(raw) as Partial<DiffuserStatus>;
        this.diffuser = {
          ...this.diffuser,
          ...parsed,
          mac: parsed.mac ?? this.diffuser.mac,
          name: parsed.name ?? this.diffuser.name,
          error: parsed.error,
        };
      } catch (err) {
        console.warn("[diffuser] invalid state JSON from MQTT:", err);
      }
    });
  }

  getStatus(): DiffuserStatus {
    return { ...this.diffuser };
  }

  getAutomation(): ScentAutomationConfig {
    return { ...this.automation };
  }

  sendCommand(cmd: DiffuserCommandRequest): void {
    this.mqtt.publish(CMD_TOPIC, cmd, false);
    console.log(`[diffuser] published command to ${CMD_TOPIC}:`, cmd);
  }

  updateAutomation(patch: Partial<ScentAutomationConfig>): ScentAutomationConfig {
    if (typeof patch.enabled === "boolean") {
      this.automation.enabled = patch.enabled;
    }
    if (typeof patch.burstSeconds === "number" && Number.isFinite(patch.burstSeconds)) {
      this.automation.burstSeconds = Math.max(30, Math.min(1800, Math.round(patch.burstSeconds)));
    }
    if (typeof patch.cooldownMinutes === "number" && Number.isFinite(patch.cooldownMinutes)) {
      this.automation.cooldownMinutes = Math.max(5, Math.min(720, Math.round(patch.cooldownMinutes)));
    }
    if (typeof patch.respectQuietHours === "boolean") {
      this.automation.respectQuietHours = patch.respectQuietHours;
    }
    this.saveAutomation();
    return this.getAutomation();
  }

  handleHvacActivated(action: "heating" | "cooling"): void {
    if (!this.automation.enabled) {
      console.log(`[diffuser] HVAC ${action} started, but auto-scent is disabled`);
      return;
    }
    if (this.automation.respectQuietHours && isInQuietHours(this.config.quietHours)) {
      console.log(`[diffuser] HVAC ${action} started, skipping auto-scent (quiet hours ${this.config.quietHours})`);
      return;
    }
    if (this.automation.lastTriggeredAt) {
      const elapsedMs = Date.now() - new Date(this.automation.lastTriggeredAt).getTime();
      const cooldownMs = this.automation.cooldownMinutes * 60_000;
      if (elapsedMs < cooldownMs) {
        const minsLeft = Math.ceil((cooldownMs - elapsedMs) / 60_000);
        console.log(`[diffuser] HVAC ${action} started, in cooldown (${minsLeft}m left)`);
        return;
      }
    }

    try {
      this.sendCommand({
        action: "burst",
        durationSeconds: this.automation.burstSeconds,
      });
      this.automation.lastTriggeredAt = new Date().toISOString();
      this.automation.lastTriggerReason = `HVAC ${action} (${this.automation.burstSeconds}s burst)`;
      this.saveAutomation();
      console.log(`[diffuser] triggered ${this.automation.burstSeconds}s scent burst for HVAC ${action}`);
    } catch (err) {
      console.error("[diffuser] failed triggering HVAC scent burst:", err);
    }
  }

  private loadAutomation(): ScentAutomationConfig {
    try {
      if (fs.existsSync(this.config.scentAutomationFile)) {
        const saved = JSON.parse(
          fs.readFileSync(this.config.scentAutomationFile, "utf8"),
        ) as Partial<ScentAutomationConfig>;
        return { ...DEFAULT_AUTOMATION, ...saved };
      }
    } catch (err) {
      console.warn("[diffuser] failed loading scent automation config:", err);
    }
    return { ...DEFAULT_AUTOMATION };
  }

  private saveAutomation(): void {
    try {
      fs.mkdirSync(path.dirname(this.config.scentAutomationFile), { recursive: true });
      fs.writeFileSync(
        this.config.scentAutomationFile,
        JSON.stringify(this.automation, null, 2),
        "utf8",
      );
    } catch (err) {
      console.warn("[diffuser] failed saving scent automation config:", err);
    }
  }
}
