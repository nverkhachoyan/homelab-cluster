import type { Hono } from "hono";
import type { z } from "zod";
import type { EventBus } from "./events.js";
import type { Logger } from "./logger.js";
import type { McpTool } from "./mcp/rpc.js";
import type { MqttClient } from "./mqtt.js";
import type { Store } from "./store.js";
import type { NotifyMode, NotifyRequest, NotifyResponse, StatusPill } from "./types.js";

export interface PluginContext<Settings> {
  settings: Settings;
  log: Logger;
  events: EventBus;
  mqtt: MqttClient;
  store<T>(name: string): Store<T>;
  every(intervalMs: number, task: () => unknown): void;
  notify(request: NotifyRequest): Promise<NotifyResponse>;
  inQuietHours(): boolean;
}

export interface Speaker {
  defaultDevice: string;
  speak(mode: NotifyMode, message: string, device: string): Promise<void>;
}

export interface PluginParts {
  routes?(app: Hono): void;
  alerts?(): string[];
  pill?(): StatusPill;
  speaker?: Speaker;
  tools?: McpTool[];
  stop?(): void;
}

export interface Plugin<Schema extends z.ZodType = z.ZodType> {
  settings: Schema;
  setup(context: PluginContext<z.output<Schema>>): PluginParts | Promise<PluginParts>;
}

export function definePlugin<Schema extends z.ZodType>(plugin: Plugin<Schema>): Plugin<Schema> {
  return plugin;
}
