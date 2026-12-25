import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHealth } from "./network.js";

const wan = {
  subsystem: "wan",
  num_sta: 39,
  isp_name: "Example ISP",
  "rx_bytes-r": 1_000_000,
  "tx_bytes-r": 50_000,
  gw_name: "Router",
  "gw_system-stats": { cpu: "41.3", mem: "52.7", uptime: "19004" },
};
const internet = {
  subsystem: "www",
  status: "ok",
  latency: 10,
  uptime: 18_869,
  xput_down: 1143,
  xput_up: 41,
  speedtest_lastrun: 1_700_000_000,
};

test("summarizes router health", () => {
  const status = parseHealth({
    data: [wan, internet, { subsystem: "wlan", num_user: 30 }, { subsystem: "lan", num_user: 9 }],
  });
  assert.equal(status.internetUp, true);
  assert.equal(status.downloadBps, 8_000_000);
  assert.deepEqual([status.wifiClients, status.wiredClients, status.totalClients], [30, 9, 39]);
  assert.equal(status.router?.cpuPercent, 41.3);
  assert.equal(status.speedtest?.downloadMbps, 1143);
});

test("reports an outage and tolerates missing values", () => {
  const status = parseHealth({
    data: [{ subsystem: "wan" }, { subsystem: "www", status: "error" }],
  });
  assert.equal(status.internetUp, false);
  assert.equal(status.latencyMs, null);
  assert.equal(status.speedtest, null);
});

test("rejects unexpected responses", () => {
  assert.throws(() => parseHealth({}), /unexpected response/);
});
