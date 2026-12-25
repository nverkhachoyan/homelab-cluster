import assert from "node:assert/strict";
import { test } from "node:test";
import { isInQuietHours } from "./quiet-hours.js";

const at = (hour: number) => new Date(2026, 0, 1, hour);

test("quiet hours can span midnight", () => {
  assert.equal(isInQuietHours("22-8", at(22)), true);
  assert.equal(isInQuietHours("22-8", at(7)), true);
  assert.equal(isInQuietHours("22-8", at(8)), false);
  assert.equal(isInQuietHours("1-5", at(3)), true);
  assert.equal(isInQuietHours("", at(3)), false);
});
