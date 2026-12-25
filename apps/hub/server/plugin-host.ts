import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseSettings } from "./config.js";
import { errorMessage } from "./errors.js";
import type { EventBus } from "./events.js";
import { createLogger, type Logger } from "./logger.js";
import type { MqttClient } from "./mqtt.js";
import type { Plugin, PluginContext, PluginParts } from "./plugin.js";
import type { Store } from "./store.js";
import type { NotifyRequest, NotifyResponse } from "./types.js";

const PLUGINS_DIR = fileURLToPath(new URL("../plugins", import.meta.url));

export interface HostServices {
  events: EventBus;
  mqtt: MqttClient | null;
  store<T>(name: string): Store<T>;
  notify(request: NotifyRequest & { source: string }): Promise<NotifyResponse>;
  inQuietHours(): boolean;
}

interface Task {
  intervalMs: number;
  run(): Promise<void>;
}

export interface LoadedPlugin {
  id: string;
  error?: string;
  parts: PluginParts;
  tasks: Task[];
}

type ImportPlugin = (id: string) => Promise<Plugin>;

async function importPlugin(id: string): Promise<Plugin> {
  const file = path.join(PLUGINS_DIR, id, "server.js");
  if (path.dirname(path.dirname(file)) !== PLUGINS_DIR || !fs.existsSync(file)) {
    throw new Error(`There is no plugin named "${id}"`);
  }
  return ((await import(file)) as { default: Plugin }).default;
}

function createTask(intervalMs: number, task: () => unknown, log: Logger): Task {
  let running = false;
  return {
    intervalMs,
    async run() {
      if (running) return;
      running = true;
      try {
        await task();
      } catch (err) {
        log.error(`scheduled task failed: ${errorMessage(err)}`);
      } finally {
        running = false;
      }
    },
  };
}

export class PluginHost {
  readonly plugins: LoadedPlugin[] = [];
  private timers: Array<ReturnType<typeof setInterval>> = [];

  constructor(
    private readonly services: HostServices,
    private readonly load: ImportPlugin = importPlugin,
  ) {}

  async loadAll(settingsById: Record<string, unknown>): Promise<void> {
    for (const [id, settings] of Object.entries(settingsById)) {
      this.plugins.push(await this.loadPlugin(id, settings ?? {}));
    }
  }

  start(): void {
    for (const { tasks } of this.plugins) {
      for (const task of tasks) {
        void task.run();
        this.timers.push(setInterval(() => void task.run(), task.intervalMs));
      }
    }
  }

  stop(): void {
    this.timers.forEach(clearInterval);
    for (const { id, parts } of this.plugins) {
      try {
        parts.stop?.();
      } catch (err) {
        console.warn(`[${id}] stopping failed: ${errorMessage(err)}`);
      }
    }
  }

  private async loadPlugin(id: string, rawSettings: unknown): Promise<LoadedPlugin> {
    const log = createLogger(id);
    const tasks: Task[] = [];
    try {
      const plugin = await this.load(id);
      const settings = parseSettings(plugin.settings, rawSettings);
      const parts = await plugin.setup(this.createContext(id, settings, log, tasks));
      log.info("loaded");
      return { id, parts, tasks };
    } catch (err) {
      const error = errorMessage(err);
      log.error(`could not start: ${error}`);
      return { id, error, parts: {}, tasks: [] };
    }
  }

  private createContext<Settings>(
    id: string,
    settings: Settings,
    log: Logger,
    tasks: Task[],
  ): PluginContext<Settings> {
    const { events, mqtt, store, notify, inQuietHours } = this.services;
    return {
      settings,
      log,
      events,
      get mqtt() {
        if (!mqtt) throw new Error("This plugin needs the mqtt section in the hub's config");
        return mqtt;
      },
      store: (name) => store(`${id}-${name}`),
      every: (intervalMs, task) => void tasks.push(createTask(intervalMs, task, log)),
      notify: (request) => notify({ ...request, source: id }),
      inQuietHours,
    };
  }
}
