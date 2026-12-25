import assert from "node:assert/strict";
import { test } from "node:test";
import { fillSecrets, parseConfig } from "./config.js";

test("fills secrets from the environment at any depth", () => {
  assert.deepEqual(fillSecrets({ a: ["Bearer ${TOKEN}", 1], b: null }, { TOKEN: "x" }), {
    a: ["Bearer x", 1],
    b: null,
  });
  assert.throws(() => fillSecrets("${TOKEN}", { TOKEN: " " }), /TOKEN is not set/);
});

test("leaves plugin secrets to the plugins, so one missing secret cannot stop the hub", () => {
  const { hub, plugins } = parseConfig(
    'apiToken: secret\nquietHours: "22-8"\nplugins:\n  solar:\n    password: ${NOT_SET}\n  empty:\n',
  );
  assert.equal(hub.port, 8080);
  assert.deepEqual(plugins, { solar: { password: "${NOT_SET}" }, empty: null });
});

test("rejects unknown and malformed settings", () => {
  assert.throws(() => parseConfig("apiToken: a\nquiethours: 22-8"), /quiethours/);
  assert.throws(() => parseConfig("apiToken: a\nquietHours: late"), /quietHours/);
  assert.throws(() => parseConfig(""), /apiToken/);
});
