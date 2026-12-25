import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyLightSetting,
  findFailure,
  parseLightState,
  readLightFeatures,
  toAlexaParameters,
} from "./lights.js";

const state = (namespace: string, name: string, value: unknown) =>
  JSON.stringify({ namespace: `Alexa.${namespace}`, name, value });

test("lists the features a light supports", () => {
  assert.deepEqual(readLightFeatures(["turnOn", "setBrightness", "setColor"]), {
    brightness: true,
    color: true,
    white: false,
  });
  assert.equal(readLightFeatures(["turnOn", "turnOff"]), undefined);
});

test("reads a colored light", () => {
  assert.deepEqual(
    parseLightState([
      state("ColorPropertiesController", "colorProperties", { name: "yellow" }),
      state("PowerController", "powerState", "ON"),
      state("BrightnessController", "brightness", 25),
    ]),
    { brightness: 25, color: "yellow", white: null },
  );
});

test("matches a color temperature to the closest white", () => {
  assert.deepEqual(
    parseLightState([
      state("ColorTemperatureController", "colorTemperatureInKelvin", 2850),
      state("ColorPropertiesController", "colorProperties", { name: "orange" }),
    ]),
    { brightness: null, color: null, white: "soft_white" },
  );
});

test("uses Alexa's parameter names", () => {
  assert.deepEqual(toAlexaParameters({ entityId: "a", action: "setBrightness", brightness: 40 }), {
    action: "setBrightness",
    brightness: "40",
  });
  assert.deepEqual(
    toAlexaParameters({ entityId: "a", action: "setColorTemperature", white: "warm_white" }),
    { action: "setColorTemperature", colorTemperatureName: "warm_white" },
  );
});

test("reports rate limiting and unreachable devices as failures", () => {
  assert.match(
    findFailure({ message: "Too many requests. Try again in some time." }) ?? "",
    /limiting requests/,
  );
  assert.match(findFailure({ errors: [{ code: "ENDPOINT_UNREACHABLE" }] }) ?? "", /can't reach/);
  assert.equal(findFailure({ errors: [], deviceStates: [] }), undefined);
});

test("tracks settings after a change", () => {
  const before = { brightness: 25, color: "yellow", white: null } as const;
  assert.deepEqual(
    applyLightSetting(before, { entityId: "a", action: "setColorTemperature", white: "white" }),
    { brightness: 25, color: null, white: "white" },
  );
  assert.equal(applyLightSetting(before, { entityId: "a", action: "turnOff" }), before);
  assert.equal(applyLightSetting(undefined, { entityId: "a", action: "turnOn" }), undefined);
});
