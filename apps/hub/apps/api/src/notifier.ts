import type {
  NotificationLogEntry,
  NotificationSource,
  NotifyMode,
  NotifyResponse,
} from "@hub/shared";
import type { AlexaService } from "./alexa.js";
import type { Config } from "./config.js";
import { errorMessage } from "./errors.js";
import { isInQuietHours } from "./quiet-hours.js";

const MAX_LOG_ENTRIES = 30;

export interface Notification {
  mode: NotifyMode;
  message: string;
  source: NotificationSource;
  urgent?: boolean;
  device?: string;
}

export class Notifier {
  private log: NotificationLogEntry[] = [];

  constructor(
    private readonly config: Config,
    private readonly alexa: AlexaService,
  ) {}

  getLog(): NotificationLogEntry[] {
    return [...this.log];
  }

  async send(notification: Notification): Promise<NotifyResponse> {
    const { mode, message, urgent = false, source } = notification;
    const device = (notification.device || this.config.alexaDevice).trim();
    const entry = { mode, message, urgent, source, device };

    if (!urgent && isInQuietHours(this.config.quietHours)) {
      const reason = `quiet hours (${this.config.quietHours}); set urgent to override`;
      console.log(`[notify] skipped (quiet hours) ${mode}: ${message}`);
      this.record({ ...entry, status: "skipped", reason });
      return { status: "skipped", reason };
    }

    try {
      await this.alexa.notify(mode, message, device);
    } catch (err) {
      const reason = errorMessage(err);
      console.error(`[notify] ${source} ${mode} failed: ${reason}`);
      this.record({ ...entry, status: "error", reason });
      throw err;
    }
    console.log(`[notify] sent ${mode}${urgent ? " (urgent)" : ""}: ${message}`);
    this.record({ ...entry, status: "sent" });
    return { status: "sent" };
  }

  private record(entry: Omit<NotificationLogEntry, "id" | "timestamp">): void {
    this.log.unshift({
      ...entry,
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    });
    this.log.length = Math.min(this.log.length, MAX_LOG_ENTRIES);
  }
}
