import assert from "node:assert/strict";
import { test } from "node:test";
import { findSkipReason, type ScentTriggerContext } from "./scent-automation.js";

const NOW = Date.parse("2026-01-01T12:00:00Z");

function context(
  overrides: Partial<ScentTriggerContext> = {},
  automation: Partial<ScentTriggerContext["automation"]> = {},
): ScentTriggerContext {
  return {
    inQuietHours: false,
    bridgeOnline: true,
    burstPending: false,
    nowMs: NOW,
    ...overrides,
    automation: {
      enabled: true,
      burstSeconds: 180,
      cooldownMinutes: 45,
      respectQuietHours: true,
      lastTriggeredAt: null,
      lastTriggerReason: null,
      ...automation,
    },
  };
}

test("triggers when nothing blocks it", () => {
  assert.equal(findSkipReason(context()), null);
});

test("cooldown ends exactly after the configured minutes", () => {
  const lastTriggeredAt = new Date(NOW - 44 * 60_000).toISOString();
  assert.match(findSkipReason(context({}, { lastTriggeredAt })) ?? "", /1m left/);
  assert.equal(findSkipReason(context({ nowMs: NOW + 60_000 }, { lastTriggeredAt })), null);
});

test("quiet hours only apply when respected", () => {
  assert.equal(findSkipReason(context({ inQuietHours: true })), "quiet hours");
  assert.equal(
    findSkipReason(context({ inQuietHours: true }, { respectQuietHours: false })),
    null,
  );
});

test("skips when disabled, pending or without a bridge", () => {
  assert.notEqual(findSkipReason(context({}, { enabled: false })), null);
  assert.notEqual(findSkipReason(context({ burstPending: true })), null);
  assert.notEqual(findSkipReason(context({ bridgeOnline: false })), null);
});
