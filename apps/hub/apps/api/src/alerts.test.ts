import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import type { BackupStatus, DiffuserStatus } from "@hub/shared";
import { AlertService, findAlerts } from "./alerts.js";
import type { Config } from "./config.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hub-alerts-"));
after(() => fs.rmSync(dir, { recursive: true }));

function status(overrides: Partial<DiffuserStatus>): DiffuserStatus {
  return {
    online: true,
    bridgeOnline: true,
    name: "Vangogh",
    mac: "AA",
    power: false,
    fan: null,
    oilPercent: 80,
    burstActive: false,
    ...overrides,
  };
}

function backupStatus(...vms: Array<Partial<BackupStatus["vms"][number]>>): BackupStatus {
  return {
    configured: true,
    online: true,
    usedBytes: null,
    totalBytes: null,
    vms: vms.map((vm) => ({
      id: "1",
      name: "k3s",
      count: 1,
      latestAt: "",
      stale: false,
      failedVerification: false,
      ...vm,
    })),
  };
}

test("reports a missing bridge and low oil", () => {
  assert.deepEqual(findAlerts(status({}), backupStatus({})), []);
  assert.deepEqual(
    findAlerts(status({ bridgeOnline: false, oilPercent: 15 }), backupStatus()).map((a) => a.kind),
    ["bridge-offline", "low-oil"],
  );
});

test("reports stale and damaged backups", () => {
  const messages = findAlerts(
    status({}),
    backupStatus({ stale: true }, { name: "frigate", failedVerification: true }),
  ).map((a) => a.message);
  assert.deepEqual(messages, ["No recent backup of k3s.", "A backup of frigate is damaged."]);
});

test("announces low oil once per refill, across restarts", async () => {
  let oilPercent = 10;
  const spoken: string[] = [];
  const config = { quietHours: "", alertStateFile: path.join(dir, "alerts.json") } as Config;
  const create = () =>
    new AlertService(
      config,
      { getStatus: () => status({ oilPercent }) },
      { getStatus: () => backupStatus() },
      {
        send: async ({ message }) => {
          spoken.push(message);
          return { status: "sent" };
        },
      },
    );

  await create().checkOil();
  const alerts = create();
  await alerts.checkOil();
  assert.equal(spoken.length, 1);
  oilPercent = 100;
  await alerts.checkOil();
  oilPercent = 9;
  await alerts.checkOil();
  assert.equal(spoken.length, 2);
});
