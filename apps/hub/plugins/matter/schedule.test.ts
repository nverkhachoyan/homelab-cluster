import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryStore } from "../../server/sdk.js";
import { BlindsSchedule, type ScheduleState } from "./schedule.js";

const silentLog = { info() {}, warn() {}, error() {} };

function setup(start: string, store = createMemoryStore<ScheduleState>()) {
  const made: number[] = [];
  const clock = { now: new Date(start), reachable: true };
  const schedule = new BlindsSchedule({
    name: "Bedroom",
    moves: [
      { at: "19:00", closedPercent: 89 },
      { at: "11:00", closedPercent: 40 },
    ],
    store,
    log: silentLog,
    now: () => clock.now,
    async moveTo(closedPercent) {
      if (!clock.reachable) throw new Error("lost");
      made.push(closedPercent);
    },
  });
  const checkAt = (time: string) => {
    clock.now = new Date(time);
    return schedule.check();
  };
  return { schedule, made, clock, checkAt, store };
}

test("makes each move once a day at its local time", async () => {
  const { made, checkAt } = setup("2027-01-05T09:00:00");
  for (const time of ["10:59:59", "11:00:10", "11:00:40", "18:59:59", "19:00:10", "19:05:00"]) {
    await checkAt(`2027-01-05T${time}`);
  }
  assert.deepEqual(made, [40, 89]);
  await checkAt("2027-01-06T11:00:10");
  assert.deepEqual(made, [40, 89, 40]);
});

test("catches up after a short restart, but not hours later or twice", async () => {
  const first = setup("2027-01-05T19:10:00");
  await first.schedule.check();
  assert.deepEqual(first.made, [89]);
  const restarted = setup("2027-01-05T19:12:00", first.store);
  await restarted.schedule.check();
  assert.deepEqual(restarted.made, []);
  const late = setup("2027-01-05T21:00:00");
  await late.schedule.check();
  assert.deepEqual(late.made, []);
});

test("keeps trying when the blinds do not answer, and reports it", async () => {
  const { schedule, made, clock, checkAt } = setup("2027-01-05T19:00:10");
  clock.reachable = false;
  await schedule.check();
  assert.deepEqual(schedule.getAlerts(), [
    "Bedroom: the scheduled 19:00 move did not get through.",
  ]);
  clock.reachable = true;
  await checkAt("2027-01-05T19:01:00");
  assert.deepEqual([made, schedule.getAlerts()], [[89], []]);
});

test("keeps local time when the clocks change", async () => {
  // Clocks go forward on 14 March 2027 in the United States.
  const { schedule } = setup("2027-03-13T20:00:00");
  const next = schedule.getNext();
  assert.equal(next?.closedPercent, 40);
  assert.equal(new Date(next!.at).getHours(), 11);
});
