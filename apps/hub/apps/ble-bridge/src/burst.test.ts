import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import type { BurstStore } from "./burst-store.js";
import { BurstController, clampBurstSeconds } from "./burst.js";

class MemoryStore implements BurstStore {
  constructor(public endsAt: number | null = null) {}
  load = () => this.endsAt;
  save = (endsAt: number) => {
    this.endsAt = endsAt;
  };
  clear = () => {
    this.endsAt = null;
  };
}

function setup(store = new MemoryStore()) {
  const calls: boolean[] = [];
  const failures = { remaining: 0 };
  const burst = new BurstController({
    store,
    onAutoOff: () => {},
    setPower: async (on) => {
      calls.push(on);
      if (failures.remaining > 0) {
        failures.remaining -= 1;
        throw new Error("unreachable");
      }
    },
  });
  return { burst, calls, failures, store };
}

async function advance(ms: number): Promise<void> {
  mock.timers.tick(ms);
  await new Promise((resolve) => setImmediate(resolve));
}

beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 }));
afterEach(() => mock.timers.reset());

test("a burst turns the diffuser off when it ends", async () => {
  const { burst, calls, store } = setup();
  await burst.start(60);
  assert.equal(burst.getStatus().burstActive, true);
  assert.equal(store.endsAt, 1_060_000);
  await advance(59_999);
  assert.deepEqual(calls, [true]);
  await advance(1);
  assert.deepEqual(calls, [true, false]);
  assert.equal(burst.getStatus().burstActive, false);
  assert.equal(store.endsAt, null);
});

test("auto-off keeps retrying until it succeeds", async () => {
  const { burst, calls, failures, store } = setup();
  await burst.start(60);
  failures.remaining = 2;
  await advance(60_000);
  await advance(30_000);
  assert.notEqual(store.endsAt, null);
  await advance(60_000);
  assert.deepEqual(calls, [true, false, false, false]);
  assert.equal(store.endsAt, null);
});

test("a restart resumes a running burst", async () => {
  const { burst, calls } = setup(new MemoryStore(1_010_000));
  burst.resume();
  assert.equal(burst.getStatus().burstActive, true);
  await advance(10_000);
  assert.deepEqual(calls, [false]);
});

test("a restart after the deadline turns the diffuser off immediately", async () => {
  const { burst, calls, store } = setup(new MemoryStore(5));
  burst.resume();
  await advance(0);
  assert.deepEqual(calls, [false]);
  assert.equal(store.endsAt, null);
});

test("a burst that fails to start still sends a safety off", async () => {
  const { burst, calls, failures } = setup();
  failures.remaining = 1;
  await assert.rejects(burst.start(60));
  assert.equal(burst.getStatus().burstActive, false);
  await advance(30_000);
  assert.deepEqual(calls, [true, false]);
});

test("a failed manual off keeps the burst deadline", async () => {
  const { burst, calls, failures } = setup();
  await burst.start(60);
  failures.remaining = 1;
  await assert.rejects(burst.setContinuousPower(false));
  await advance(60_000);
  assert.deepEqual(calls, [true, false, false]);
});

test("turning the diffuser on cancels the burst deadline", async () => {
  const { burst, calls } = setup();
  await burst.start(60);
  await burst.setContinuousPower(true);
  await advance(120_000);
  assert.deepEqual(calls, [true, true]);
});

test("stopping mid-burst turns the diffuser off", async () => {
  const { burst, calls, store } = setup();
  await burst.start(60);
  await burst.stop();
  assert.deepEqual(calls, [true, false]);
  assert.equal(store.endsAt, null);
});

test("burst durations are clamped and default when invalid", () => {
  assert.equal(clampBurstSeconds(5, 180), 30);
  assert.equal(clampBurstSeconds(99_999, 180), 1800);
  assert.equal(clampBurstSeconds(Number.NaN, 180), 180);
  assert.equal(clampBurstSeconds("60", 180), 180);
});
