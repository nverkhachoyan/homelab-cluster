import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryStore } from "../../server/sdk.js";
import { OilReminder } from "./oil-reminder.js";

test("announces low oil once per refill, across restarts", async () => {
  let oilPercent = 10;
  const spoken: string[] = [];
  const store = createMemoryStore<{ lowOilAnnounced: boolean }>();
  const create = () =>
    new OilReminder({
      store,
      getStatus: () => ({ oilPercent, isLowOnOil: oilPercent <= 15 }),
      inQuietHours: () => false,
      speak: async (message) => void spoken.push(message),
    });

  await create().check();
  const reminder = create();
  await reminder.check();
  assert.equal(spoken.length, 1);
  oilPercent = 100;
  await reminder.check();
  oilPercent = 9;
  await reminder.check();
  assert.equal(spoken.length, 2);
});
