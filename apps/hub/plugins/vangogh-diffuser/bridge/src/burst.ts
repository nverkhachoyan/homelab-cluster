import type { BurstStore } from "./burst-store.js";

const MIN_BURST_SECONDS = 30;
const MAX_BURST_SECONDS = 1800;
const FIRST_RETRY_MS = 30_000;
const MAX_RETRY_MS = 5 * 60_000;

export function clampBurstSeconds(requested: unknown, fallback: number): number {
  const seconds =
    typeof requested === "number" && Number.isFinite(requested) ? requested : fallback;
  return Math.max(MIN_BURST_SECONDS, Math.min(MAX_BURST_SECONDS, Math.round(seconds)));
}

export interface BurstControllerDeps {
  setPower(on: boolean): Promise<void>;
  store: BurstStore;
  onAutoOff(error?: Error): void;
}

export class BurstController {
  private endsAt: number | null = null;
  private running = false;
  private timer?: ReturnType<typeof setTimeout>;
  private failedOffAttempts = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: BurstControllerDeps) {}

  getStatus(): { burstActive: boolean; burstEndsAt: string | null } {
    const active = this.running && this.endsAt !== null;
    return {
      burstActive: active,
      burstEndsAt: active ? new Date(this.endsAt!).toISOString() : null,
    };
  }

  resume(): void {
    const endsAt = this.deps.store.load();
    if (endsAt === null) return;
    this.running = true;
    this.arm(endsAt);
  }

  start(durationSeconds: number): Promise<void> {
    return this.enqueue(async () => {
      const durationMs = durationSeconds * 1000;
      this.running = false;
      this.arm(Date.now() + durationMs);
      try {
        await this.deps.setPower(true);
      } catch (err) {
        this.arm(Date.now(), FIRST_RETRY_MS);
        throw err;
      }
      this.running = true;
      this.arm(Date.now() + durationMs);
    });
  }

  setContinuousPower(on: boolean): Promise<void> {
    return this.enqueue(async () => {
      await this.deps.setPower(on);
      this.disarm();
    });
  }

  async stop(): Promise<void> {
    clearTimeout(this.timer);
    if (this.endsAt === null) return;
    await this.enqueue(async () => {
      await this.deps.setPower(false);
      this.disarm();
    });
  }

  private arm(endsAt: number, delayMs = Math.max(0, endsAt - Date.now())): void {
    this.endsAt = endsAt;
    this.failedOffAttempts = 0;
    this.deps.store.save(endsAt);
    this.scheduleOff(delayMs);
  }

  private disarm(): void {
    clearTimeout(this.timer);
    this.endsAt = null;
    this.running = false;
    this.failedOffAttempts = 0;
    this.deps.store.clear();
  }

  private scheduleOff(delayMs: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.enqueue(() => this.turnOffIfDue()), delayMs);
  }

  private async turnOffIfDue(): Promise<void> {
    if (this.endsAt === null || this.endsAt > Date.now()) return;
    try {
      await this.deps.setPower(false);
      this.disarm();
      this.deps.onAutoOff();
    } catch (err) {
      const delayMs = Math.min(FIRST_RETRY_MS * 2 ** this.failedOffAttempts, MAX_RETRY_MS);
      this.failedOffAttempts += 1;
      this.scheduleOff(delayMs);
      this.deps.onAutoOff(err instanceof Error ? err : new Error(String(err)));
    }
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work);
    this.queue = next.catch(() => {});
    return next;
  }
}
