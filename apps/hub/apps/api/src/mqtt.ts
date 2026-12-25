import mqtt, { type MqttClient } from "mqtt";
import type { FrigateEventSummary } from "@hub/shared";
import type { AlexaService } from "./alexa.js";
import type { Config } from "./config.js";

const MAX_RECENT_EVENTS = 50;

interface FrigateEventPayload {
  type?: string;
  after?: {
    id?: string;
    camera?: string;
    label?: string;
    sub_label?: string | [string, number] | null;
  };
}

export class MqttBridge {
  private client?: MqttClient;
  private connected = false;
  private recentEvents: FrigateEventSummary[] = [];
  private topicHandlers = new Map<string, Array<(payload: string) => void>>();

  constructor(
    private readonly config: Config,
    private readonly alexa: AlexaService,
  ) {}

  getStatus() {
    return {
      connected: this.connected,
      brokerUrl: this.config.mqttUrl,
    };
  }

  getRecentEvents(): FrigateEventSummary[] {
    return [...this.recentEvents];
  }

  start(): void {
    this.client = mqtt.connect(this.config.mqttUrl, {
      clientId: "homelab-hub",
      username: this.config.mqttUsername || undefined,
      password: this.config.mqttPassword || undefined,
      reconnectPeriod: 5000,
    });

    this.client.on("connect", () => {
      this.connected = true;
      console.log(`[mqtt] connected to ${this.config.mqttUrl}`);
      const topics = ["frigate/events", ...this.topicHandlers.keys()];
      for (const topic of topics) {
        this.client?.subscribe(topic, (err) => {
          if (err) console.error(`[mqtt] subscribe ${topic} error:`, err.message);
        });
      }
    });

    this.client.on("close", () => {
      if (this.connected) console.warn("[mqtt] disconnected");
      this.connected = false;
    });

    this.client.on("error", (err) => {
      console.error("[mqtt] error:", err.message);
    });

    this.client.on("message", (topic, payload) => {
      const raw = payload.toString("utf8");
      if (topic === "frigate/events") {
        void this.handleFrigateEvent(raw);
        return;
      }
      const handlers = this.topicHandlers.get(topic);
      if (handlers) {
        for (const fn of handlers) {
          try {
            fn(raw);
          } catch (err) {
            console.error(`[mqtt] handler error for ${topic}:`, err);
          }
        }
      }
    });
  }

  onTopic(topic: string, handler: (payload: string) => void): void {
    const list = this.topicHandlers.get(topic) ?? [];
    list.push(handler);
    this.topicHandlers.set(topic, list);
    if (this.connected) {
      this.client?.subscribe(topic, (err) => {
        if (err) console.error(`[mqtt] subscribe ${topic} error:`, err.message);
      });
    }
  }

  publish(topic: string, payload: unknown, retain = false): void {
    if (!this.client || !this.connected) {
      throw new Error("MQTT broker is not connected");
    }
    const body = typeof payload === "string" ? payload : JSON.stringify(payload);
    this.client.publish(topic, body, { retain, qos: 1 });
  }

  stop(): void {
    this.client?.end(true);
  }

  private async handleFrigateEvent(raw: string): Promise<void> {
    let parsed: FrigateEventPayload;
    try {
      parsed = JSON.parse(raw) as FrigateEventPayload;
    } catch {
      return;
    }

    const after = parsed.after;
    if (!after?.camera || !after?.label) return;

    const subLabel = Array.isArray(after.sub_label)
      ? after.sub_label[0]
      : (after.sub_label ?? null);

    const isDoorbellRing =
      parsed.type === "new" &&
      after.camera === this.config.doorbellCamera &&
      after.label === this.config.doorbellLabel;

    let announced = false;
    if (isDoorbellRing) {
      try {
        await this.alexa.notify("announce", this.config.doorbellMessage);
        announced = true;
        this.alexa.recordNotification({
          mode: "announce",
          device: this.config.alexaDevice,
          message: this.config.doorbellMessage,
          urgent: true,
          status: "sent",
          source: "doorbell",
        });
        console.log(`[mqtt] doorbell ring announced: ${this.config.doorbellMessage}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.alexa.recordNotification({
          mode: "announce",
          device: this.config.alexaDevice,
          message: this.config.doorbellMessage,
          urgent: true,
          status: "error",
          reason: msg,
          source: "doorbell",
        });
        console.error(`[mqtt] doorbell announce failed: ${msg}`);
      }
    }

    if (parsed.type === "new" || isDoorbellRing) {
      this.recentEvents.unshift({
        id: after.id ?? `${Date.now()}`,
        type: parsed.type ?? "unknown",
        camera: after.camera,
        label: after.label,
        subLabel,
        receivedAt: new Date().toISOString(),
        announced,
      });
      if (this.recentEvents.length > MAX_RECENT_EVENTS) {
        this.recentEvents.length = MAX_RECENT_EVENTS;
      }
    }
  }
}
