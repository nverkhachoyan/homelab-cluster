import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryStore } from "../../server/sdk.js";
import { Scheduler, type ScheduleState } from "./schedule.js";

const silentLog = { info() {}, warn() {}, error() {} };
const MOVES = [
  { at: "11:00", openPercent: 73 },
  { at: "19:00", openPercent: 11 },
];

function setup(
  start: string,
  store = createMemoryStore<Partial<ScheduleState>>({ enabled: true, moves: MOVES }),
) {
  const made: number[] = [];
  const clock = { now: new Date(start), reachable: true };
  const scheduler = new Scheduler({
    name: "Bedroom",
    store,
    log: silentLog,
    now: () => clock.now,
    async moveTo(openPercent) {
      if (!clock.reachable) throw new Error("lost");
      made.push(openPercent);
    },
  });
  const checkAt = (time: string) => {
    clock.now = new Date(time);
    return scheduler.check();
  };
  return { scheduler, made, clock, checkAt, store };
}

test("makes each move once a day at its local time", async () => {
  const { made, checkAt } = setup("2027-01-05T09:00:00");
  for (const time of ["10:59:59", "11:00:10", "11:00:40", "18:59:59", "19:00:10", "19:05:00"]) {
    await checkAt(`2027-01-05T${time}`);
  }
  assert.deepEqual(made, [73, 11]);
  await checkAt("2027-01-06T11:00:10");
  assert.deepEqual(made, [73, 11, 73]);
});

test("catches up after a short restart, but not hours later or twice", async () => {
  const first = setup("2027-01-05T19:10:00");
  await first.scheduler.check();
  assert.deepEqual(first.made, [11]);
  const restarted = setup("2027-01-05T19:12:00", first.store);
  await restarted.scheduler.check();
  assert.deepEqual(restarted.made, []);
  const late = setup("2027-01-05T21:00:00");
  await late.scheduler.check();
  assert.deepEqual(late.made, []);
});

test("keeps trying when the blinds do not answer, and reports it", async () => {
  const { scheduler, made, clock, checkAt } = setup("2027-01-05T19:00:10");
  clock.reachable = false;
  await scheduler.check();
  assert.deepEqual(scheduler.getAlerts(), [
    "Bedroom: the scheduled 19:00 move did not get through.",
  ]);
  clock.reachable = true;
  await checkAt("2027-01-05T19:01:00");
  assert.deepEqual([made, scheduler.getAlerts()], [[11], []]);
});

test("saves changes in time order without moving for a time that just passed", async () => {
  const { scheduler, made, checkAt, store } = setup("2027-01-05T19:10:00");
  scheduler.update({
    enabled: true,
    moves: [
      { at: "19:05", openPercent: 5 },
      { at: "08:30", openPercent: 50 },
    ],
  });
  await scheduler.check();
  assert.deepEqual(made, []);
  const restarted = setup("2027-01-05T19:11:00", store);
  assert.deepEqual(
    restarted.scheduler.get().moves.map(({ at }) => at),
    ["08:30", "19:05"],
  );
  await checkAt("2027-01-06T08:30:05");
  assert.deepEqual(made, [50]);
});

test("does nothing while switched off or empty", async () => {
  const { scheduler, made } = setup("2027-01-05T19:00:10");
  scheduler.update({ enabled: false, moves: MOVES });
  await scheduler.check();
  assert.deepEqual([made, scheduler.getNext()], [[], null]);
  const empty = setup("2027-01-05T19:00:10", createMemoryStore());
  await empty.scheduler.check();
  assert.deepEqual([empty.made, empty.scheduler.getNext()], [[], null]);
});

test("keeps local time when the clocks change", () => {
  // Clocks go forward on 14 March 2027 in the United States.
  const { scheduler } = setup("2027-03-13T20:00:00");
  const next = scheduler.getNext();
  assert.equal(next?.openPercent, 73);
  assert.equal(new Date(next!.at).getHours(), 11);
});
