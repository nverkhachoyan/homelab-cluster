import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeSnapshots, type Snapshot } from "./backups.js";

const NOW_SECONDS = 1_800_000_000;
const HOUR = 3600;

function snapshot(id: string, hoursAgo: number, extra: Partial<Snapshot> = {}): Snapshot {
  return { "backup-id": id, "backup-time": NOW_SECONDS - hoursAgo * HOUR, size: 1, ...extra };
}

test("summarizes finished backups and flags stale or damaged ones", () => {
  const vms = summarizeSnapshots(
    [
      snapshot("100", 30, { comment: "k3s" }),
      snapshot("100", 6, { comment: "k3s" }),
      snapshot("101", 40, { verification: { state: "failed" } }),
      snapshot("101", 1, { size: null }),
    ],
    36,
    NOW_SECONDS * 1000,
  );
  assert.deepEqual(
    vms.map(({ name, count, stale, failedVerification }) => ({
      name,
      count,
      stale,
      failedVerification,
    })),
    [
      { name: "k3s", count: 2, stale: false, failedVerification: false },
      { name: "VM 101", count: 1, stale: true, failedVerification: true },
    ],
  );
});
