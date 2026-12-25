import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPowerPayload, framePayload, parseTlvPayload } from "./protocol.js";

function booleanPoint(dp: number, value: number): Buffer {
  return Buffer.from([0x00, dp, 0x01, value]);
}

function variablePoint(dp: number, data: Buffer): Buffer {
  return Buffer.concat([Buffer.from([0x00, dp, 0xaf, 0x00, data.length]), data]);
}

test("power commands fit in one frame", () => {
  assert.deepEqual(framePayload(buildPowerPayload(true), 7), [
    Buffer.from([7, 1, 0xff, 0x01, 0x00, 0x01, 0x01, 0x01]),
  ]);
});

test("payloads filling the last frame get an empty terminator", () => {
  const frames = framePayload(Buffer.alloc(36, 0xaa), 9);
  assert.deepEqual(
    frames.map((f) => f.length),
    [20, 20, 2],
  );
  assert.deepEqual(frames[2], Buffer.from([9, 3]));
});

test("parses power, name, versions and oil level", () => {
  const oil = Buffer.alloc(13);
  oil.writeUInt16BE(200, 1);
  oil.writeUInt16BE(178, 5);
  const state = parseTlvPayload(
    Buffer.concat([
      Buffer.from([0x00, 0x05]),
      booleanPoint(1, 1),
      variablePoint(2, Buffer.from([0, 0, 1])),
      variablePoint(5, Buffer.from("00.10.00 012.39.10")),
      variablePoint(6, Buffer.from("Attic\0\0\0")),
      variablePoint(8, oil),
    ]),
  );
  assert.deepEqual(state, {
    name: "Attic",
    power: true,
    fan: true,
    oilPercent: 89,
    pcbaVersion: "00.10.00",
    firmwareVersion: "012.39.10",
  });
});

test("keeps earlier values when a payload is truncated or unknown", () => {
  const power = Buffer.concat([Buffer.from([0x00, 0x02]), booleanPoint(1, 0)]);
  const truncated = Buffer.concat([power, Buffer.from([0x00, 0x08, 0xaf, 0x00, 0x0d, 0x01])]);
  const unknown = Buffer.concat([power, Buffer.from([0x00, 0x09, 0x77, 0x01])]);
  assert.equal(parseTlvPayload(truncated).power, false);
  assert.equal(parseTlvPayload(truncated).oilPercent, null);
  assert.equal(parseTlvPayload(unknown).power, false);
  assert.equal(parseTlvPayload(Buffer.alloc(0)).power, null);
});
