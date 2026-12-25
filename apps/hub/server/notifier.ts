import { errorMessage } from "./errors.js";
import { createLogger } from "./logger.js";
import type { Speaker } from "./plugin.js";
import { isInQuietHours } from "./quiet-hours.js";
import type { NotificationLogEntry, NotifyRequest, NotifyResponse } from "./types.js";

const MAX_LOG_ENTRIES = 30;
const log = createLogger("notify");

export class Notifier {
  speaker?: Speaker;
  private entries: NotificationLogEntry[] = [];

  constructor(private readonly quietHours: string) {}

  getLog(): NotificationLogEntry[] {
    return [...this.entries];
  }

  async send(request: NotifyRequest & { source: string }): Promise<NotifyResponse> {
    if (!this.speaker) throw new Error("No enabled plugin can speak");
    const { mode, message, source, urgent = false } = request;
    const device = request.device?.trim() || this.speaker.defaultDevice;
    const entry = { mode, message, urgent, source, device };

    if (!urgent && isInQuietHours(this.quietHours)) {
      const reason = `quiet hours (${this.quietHours}); set urgent to override`;
      log.info(`skipped (quiet hours) ${mode}: ${message}`);
      this.record({ ...entry, status: "skipped", reason });
      return { status: "skipped", reason };
    }

    try {
      await this.speaker.speak(mode, message, device);
    } catch (err) {
      const reason = errorMessage(err);
      log.error(`${source} ${mode} failed: ${reason}`);
      this.record({ ...entry, status: "error", reason });
      throw err;
    }
    log.info(`sent ${mode}${urgent ? " (urgent)" : ""}: ${message}`);
    this.record({ ...entry, status: "sent" });
    return { status: "sent" };
  }

  private record(entry: Omit<NotificationLogEntry, "id" | "timestamp">): void {
    this.entries.unshift({
      ...entry,
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    });
    this.entries.length = Math.min(this.entries.length, MAX_LOG_ENTRIES);
  }
}
