import { errorMessage, type Logger, type Store } from "../../server/sdk.js";
import type { NextMove } from "./types.js";

/** How long after its time a move is still made, for example after a restart or a lost message. */
const GRACE_MS = 30 * 60_000;

export interface ScheduledMove {
  /** Local time, `HH:MM`. */
  at: string;
  closedPercent: number;
}

export interface ScheduleState {
  lastMoveAt: string;
}

interface ScheduleOptions {
  name: string;
  moves: ScheduledMove[];
  store: Store<ScheduleState>;
  log: Logger;
  moveTo(closedPercent: number): Promise<unknown>;
  now?(): Date;
}

function occurrence(at: string, now: Date, dayOffset: number): Date {
  const [hours, minutes] = at.split(":").map(Number);
  const date = new Date(now);
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

export class BlindsSchedule {
  private failedAt?: string;

  constructor(private readonly options: ScheduleOptions) {}

  getNext(): NextMove | null {
    const now = this.now();
    const upcoming = this.list(now, [0, 1]).filter(({ date }) => date > now);
    const next = upcoming[0];
    return next ? { at: next.date.toISOString(), closedPercent: next.closedPercent } : null;
  }

  getAlerts(): string[] {
    return this.failedAt
      ? [`${this.options.name}: the scheduled ${this.failedAt} move did not get through.`]
      : [];
  }

  /** Makes the latest move that is due and has not been made yet. */
  async check(): Promise<void> {
    const { store, log, name, moveTo } = this.options;
    const now = this.now();
    const due = this.list(now, [-1, 0]).findLast(({ date }) => date <= now);
    if (!due || now.getTime() - due.date.getTime() > GRACE_MS) return;
    const lastMoveAt = store.read()?.lastMoveAt;
    if (lastMoveAt && new Date(lastMoveAt) >= due.date) return;

    try {
      await moveTo(due.closedPercent);
      store.write({ lastMoveAt: due.date.toISOString() });
      this.failedAt = undefined;
      log.info(`${name}: scheduled ${due.at} move to ${due.closedPercent}% closed`);
    } catch (err) {
      this.failedAt = due.at;
      log.warn(`${name}: scheduled ${due.at} move failed: ${errorMessage(err)}`);
    }
  }

  private list(now: Date, dayOffsets: number[]): Array<ScheduledMove & { date: Date }> {
    return dayOffsets
      .flatMap((day) =>
        this.options.moves.map((move) => ({ ...move, date: occurrence(move.at, now, day) })),
      )
      .sort((a, b) => a.date.getTime() - b.date.getTime());
  }

  private now(): Date {
    return this.options.now?.() ?? new Date();
  }
}
