import mqtt, { type MqttClient as Connection } from "mqtt";
import type { HubConfig } from "./config.js";

export interface MqttMessage {
  topic: string;
  payload: Buffer;
  retained: boolean;
}

export type MessageHandler = (message: MqttMessage) => void;

export function topicMatches(filter: string, topic: string): boolean {
  const filterParts = filter.split("/");
  const topicParts = topic.split("/");
  return (
    filterParts.length === topicParts.length &&
    filterParts.every((part, i) => part === "+" || part === topicParts[i])
  );
}

export interface MqttClient {
  subscribe(filter: string, handler: MessageHandler): void;
  publish(topic: string, payload: unknown): void;
}

export class MqttConnection implements MqttClient {
  private client?: Connection;
  connected = false;
  private subscriptions: Array<{ filter: string; handler: MessageHandler }> = [];

  constructor(private readonly settings: NonNullable<HubConfig["mqtt"]>) {}

  subscribe(filter: string, handler: MessageHandler): void {
    this.subscriptions.push({ filter, handler });
    if (this.connected) this.subscribeOnBroker(filter);
  }

  start(): void {
    this.client = mqtt.connect(this.settings.url, {
      clientId: "homelab-hub",
      username: this.settings.username,
      password: this.settings.password,
      reconnectPeriod: 5000,
      resubscribe: false,
    });

    this.client.on("connect", () => {
      this.connected = true;
      console.log(`[mqtt] connected to ${this.settings.url}`);
      for (const { filter } of this.subscriptions) this.subscribeOnBroker(filter);
    });

    this.client.on("close", () => {
      if (this.connected) console.warn("[mqtt] disconnected");
      this.connected = false;
    });

    this.client.on("error", (err) => {
      console.error("[mqtt] error:", err.message);
    });

    this.client.on("message", (topic, payload, packet) => {
      this.dispatch({ topic, payload, retained: Boolean(packet.retain) });
    });
  }

  publish(topic: string, payload: unknown): void {
    if (!this.client || !this.connected) {
      throw new Error("MQTT broker is not connected");
    }
    this.client.publish(topic, JSON.stringify(payload), { qos: 1 });
  }

  stop(): void {
    this.client?.end(true);
  }

  private subscribeOnBroker(filter: string): void {
    this.client?.subscribe(filter, (err) => {
      if (err) console.error(`[mqtt] subscribe ${filter} error:`, err.message);
    });
  }

  private dispatch(message: MqttMessage): void {
    for (const { filter, handler } of this.subscriptions) {
      if (!topicMatches(filter, message.topic)) continue;
      try {
        handler(message);
      } catch (err) {
        console.error(`[mqtt] handler error for ${message.topic}:`, err);
      }
    }
  }
}
