import assert from "node:assert/strict";
import { test } from "node:test";
import { energyOn, recordDay, type SolarDay } from "./solar-history.js";
import { HttpStatusError } from "./local-https.js";
import { emptyIfNoMatches, parseReading } from "./solar.js";

const NOW = Date.parse("2026-06-01T20:00:00Z");

test("reads production, the house meter and active panels", () => {
  const inverter = (index: number, kw: string, measured: string): Array<[string, string]> => [
    [`/sys/devices/inverter/${index}/p3phsumKw`, kw],
    [`/sys/devices/inverter/${index}/msmtEps`, measured],
  ];
  const reading = parseReading(
    new Map([
      ["/sys/livedata/pv_p", "3.25"],
      ["/sys/livedata/pv_en", "10320.5"],
      ["/sys/livedata/net_p", "nan"],
      ["/sys/devices/meter/0/prodMdlNm", "PVS6M0400p"],
      ["/sys/devices/meter/0/p3phsumKw", "3.25"],
      ["/sys/devices/meter/1/prodMdlNm", "PVS6M0400c"],
      ["/sys/devices/meter/1/p3phsumKw", "-4.29"],
      ["/sys/devices/meter/1/netLtea3phsumKwh", "-12748.19"],
      ...inverter(0, "0.31", "2026-06-01T19:55:00Z"),
      ...inverter(1, "0.0001", "2026-06-01T19:55:00Z"),
      ...inverter(10, "0.31", "2026-06-01T12:00:00Z"),
    ]),
    NOW,
  );
  assert.deepEqual(reading, {
    productionKw: 3.25,
    lifetimeKwh: 10320.5,
    houseMeterKw: -4.29,
    houseMeterKwh: -12748.19,
    panelCount: 3,
    activePanels: 1,
  });
});

test("missing or invalid values become null", () => {
  const reading = parseReading(new Map([["/sys/livedata/pv_p", "nan"]]), NOW);
  assert.equal(reading.productionKw, null);
  assert.equal(reading.lifetimeKwh, null);
});

test("daily energy needs a reading from the day before", () => {
  let days: SolarDay[] = recordDay([], "2026-02-28", 100);
  assert.equal(energyOn(days, "2026-02-28"), null);
  days = recordDay(days, "2026-03-01", 104);
  days = recordDay(days, "2026-03-01", 112);
  assert.equal(energyOn(days, "2026-03-01"), 12);
  days = recordDay(days, "2026-03-04", 150);
  assert.equal(energyOn(days, "2026-03-04"), null);
});

test("treats a query without matches as empty but keeps other failures", () => {
  assert.deepEqual(emptyIfNoMatches(new HttpStatusError(400)), []);
  assert.throws(() => emptyIfNoMatches(new HttpStatusError(500)), /HTTP 500/);
});
