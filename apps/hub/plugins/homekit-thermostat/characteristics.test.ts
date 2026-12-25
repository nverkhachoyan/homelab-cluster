import assert from "node:assert/strict";
import { test } from "node:test";
import { findCharacteristicIds, readValues } from "./characteristics.js";

const uuid = (type: string) => `${type.padStart(8, "0")}-0000-1000-8000-0026BB765291`;

const accessories = {
  accessories: [
    {
      aid: 1,
      services: [
        { type: uuid("3E"), characteristics: [{ type: uuid("23"), iid: 5 }] },
        {
          type: uuid("4A"),
          characteristics: [
            { type: uuid("F"), iid: 275 },
            { type: uuid("33"), iid: 276 },
            { type: "11", iid: 277 },
            { type: uuid("35"), iid: 278 },
          ],
        },
      ],
    },
  ],
};

test("finds the thermostat's characteristics by their HomeKit types", () => {
  assert.deepEqual(findCharacteristicIds(accessories), {
    action: "1.275",
    mode: "1.276",
    currentTemp: "1.277",
    targetTemp: "1.278",
  });
  assert.throws(() => findCharacteristicIds({ accessories: [] }), /not a thermostat/);
});

test("reads only the reported values", () => {
  const ids = findCharacteristicIds(accessories);
  assert.deepEqual(
    readValues(ids, [
      { aid: 1, iid: 277, value: 21.5 },
      { aid: 1, iid: 999, value: 3 },
      { aid: 1, iid: 276, value: null },
    ]),
    { currentTemp: 21.5 },
  );
});
