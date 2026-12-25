import { createRequire } from "node:module";
import { createBluetooth, type Adapter, type Bluetooth } from "node-ble";

const require = createRequire(import.meta.url);
const buildTypedValue = require("node-ble/src/buildTypedValue") as (
  type: string,
  value: unknown,
) => unknown;

// Reverse-engineered from Aroma360 A360 Diffuser (com.aroma360.kube) GranwinAgent / ScentBLE:
// Local unencrypted BLE TLV service (manufacturer 0x460c).
export const LOCAL_SERVICE_UUID = "0000ee01-0000-1000-8000-00805f9b34fb";
export const LOCAL_NOTIFY_UUID = "0000ee02-0000-1000-8000-00805f9b34fb";
export const LOCAL_WRITE_UUID = "0000ee03-0000-1000-8000-00805f9b34fb";

export interface VangoghState {
  name: string;
  power: boolean | null;
  fan: boolean | null;
  oilPercent: number | null;
  pcbaVersion?: string;
  firmwareVersion?: string;
}

/** Frame a raw payload into 20-byte BLE chunks: [msgId, chunkIdx(1-based), ...data(<=18B)]. */
export function framePayload(payload: Buffer, msgId = Math.floor(Math.random() * 254) + 1): Buffer[] {
  const chunks: Buffer[] = [];
  for (let offset = 0; offset < payload.length; offset += 18) {
    const slice = payload.subarray(offset, offset + 18);
    chunks.push(Buffer.concat([Buffer.from([msgId & 0xff, chunks.length + 1]), slice]));
  }
  if (payload.length === 0 || payload.length % 18 === 0) {
    chunks.push(Buffer.from([msgId & 0xff, chunks.length + 1]));
  }
  return chunks;
}

/** Build raw status query payload: [0x00]. */
export function buildStatusQueryPayload(): Buffer {
  return Buffer.from([0x00]);
}

/** Build raw power command payload: [0xFF, count=1, DP=0x0001, type=0x01, value=0|1]. */
export function buildPowerPayload(on: boolean): Buffer {
  return Buffer.from([0xff, 0x01, 0x00, 0x01, 0x01, on ? 0x01 : 0x00]);
}

/** Decode the merged TLV payload returned on 0000ee02. */
export function parseTlvPayload(buf: Buffer): VangoghState {
  const result: VangoghState = {
    name: "Vangogh 2.0",
    power: null,
    fan: null,
    oilPercent: null,
  };
  if (buf.length < 4) return result;

  // Header is 2 bytes: [0x00, dpCount] (or similar); iterate DPs safely.
  let idx = 2;
  while (idx + 3 <= buf.length) {
    const dp = (buf[idx] << 8) | buf[idx + 1];
    const type = buf[idx + 2];
    idx += 3;

    if (type === 0x01 || type === 0x11) {
      // 1-byte boolean DP (DP 1 = power, DP 3 = child lock)
      if (idx + 1 > buf.length) break;
      const val = buf[idx];
      idx += 1;
      if (dp === 1) result.power = val === 1;
    } else if (type === 0xaf || type === 0xbf) {
      // Variable-length DP: 2-byte big-endian length followed by data
      if (idx + 2 > buf.length) break;
      const len = (buf[idx] << 8) | buf[idx + 1];
      idx += 2;
      if (idx + len > buf.length) break;
      const data = buf.subarray(idx, idx + len);
      idx += len;

      if (dp === 2 && data.length >= 3) {
        result.fan = data[2] > 0;
      } else if (dp === 5 && data.length >= 8) {
        const txt = data.toString("ascii").replace(/\0/g, "").trim();
        const parts = txt.split(/\s+/);
        if (parts[0]) result.pcbaVersion = parts[0];
        if (parts[1]) result.firmwareVersion = parts[1];
      } else if (dp === 6 && data.length > 0) {
        const name = data.subarray(0, Math.min(16, data.length)).toString("utf8").replace(/\0+$/, "").trim();
        if (name) result.name = name;
      } else if (dp === 8) {
        if (data.length === 2) {
          result.oilPercent = data[1];
        } else if (data.length >= 13) {
          const max = (data[1] << 8) | data[2];
          const remaining = (data[5] << 8) | data[6];
          if (max > 0) result.oilPercent = Math.round((remaining * 100) / max);
        }
      }
    } else {
      // Unknown DP encoding — stop safely rather than misaligning
      break;
    }
  }

  return result;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export class VangoghBleClient {
  private bluetooth?: Bluetooth;
  private destroyFn?: () => void;
  private adapter?: Adapter;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly mac: string) {}

  private async ensureAdapter(): Promise<Adapter> {
    if (!this.adapter) {
      const { bluetooth, destroy } = createBluetooth();
      this.bluetooth = bluetooth;
      this.destroyFn = destroy;
      this.adapter = await bluetooth.defaultAdapter();
    }
    return this.adapter;
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => {});
    return next;
  }

  async queryStatus(): Promise<VangoghState> {
    return this.enqueue(() => this.withRetries("queryStatus", () => this.sendAndRead(buildStatusQueryPayload())));
  }

  async setPower(on: boolean): Promise<VangoghState> {
    return this.enqueue(() =>
      this.withRetries(`setPower(${on ? "on" : "off"})`, async () => {
        const state = await this.sendAndRead(buildPowerPayload(on), false);
        if (state.power === null) state.power = on;
        return state;
      }),
    );
  }

  destroy(): void {
    this.destroyFn?.();
    this.adapter = undefined;
    this.bluetooth = undefined;
    this.destroyFn = undefined;
  }

  private async withRetries<T>(label: string, fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[ble] ${label} attempt ${attempt}/${maxAttempts} failed: ${msg}`);
        if (attempt < maxAttempts) {
          await sleep(1500 * attempt);
        }
      }
    }
    throw lastErr;
  }

  private async sendAndRead(payload: Buffer, expectNotify = true): Promise<VangoghState> {
    const adapter = await this.ensureAdapter();
    // Always register our own D-Bus client LE discovery session (another desktop app may
    // already have Discovering=true without Transport=le, which causes adapter.startDiscovery
    // to throw "Discovery already in progress" before setting our filter).
    const helper = (adapter as unknown as {
      helper?: { callMethod: (method: string, ...args: unknown[]) => Promise<unknown> };
    }).helper;
    let startedOurScan = false;
    try {
      if (helper) {
        await helper.callMethod("SetDiscoveryFilter", {
          Transport: buildTypedValue("string", "le"),
        });
        await helper.callMethod("StartDiscovery");
        startedOurScan = true;
      } else if (!(await adapter.isDiscovering())) {
        await adapter.startDiscovery().catch(() => {});
        startedOurScan = true;
      }
    } catch {
      // Proceed to waitDevice even if another discovery is active
    }

    let device: Awaited<ReturnType<Adapter["waitDevice"]>>;
    try {
      device = await adapter.waitDevice(this.mac, 12_000);
    } finally {
      if (startedOurScan) {
        if (helper) {
          await helper.callMethod("StopDiscovery").catch(() => {});
        } else {
          await adapter.stopDiscovery().catch(() => {});
        }
      }
    }
    await sleep(250);

    let notifyChar: Awaited<ReturnType<Awaited<ReturnType<Awaited<ReturnType<typeof device.gatt>>["getPrimaryService"]>>["getCharacteristic"]>> | undefined;
    try {
      await device.connect();
      const gatt = await device.gatt();
      const svc = await gatt.getPrimaryService(LOCAL_SERVICE_UUID);
      notifyChar = await svc.getCharacteristic(LOCAL_NOTIFY_UUID);
      const writeChar = await svc.getCharacteristic(LOCAL_WRITE_UUID);

      const chunks: Buffer[] = [];
      let resolveDone!: () => void;
      let rejectDone!: (err: Error) => void;
      const done = new Promise<void>((res, rej) => {
        resolveDone = res;
        rejectDone = rej;
      });

      const timer = setTimeout(() => {
        if (chunks.length > 0 || !expectNotify) {
          resolveDone();
        } else {
          rejectDone(new Error("Timed out waiting for diffuser BLE response"));
        }
      }, expectNotify ? 6000 : 2500);

      const onChanged = (buf: Buffer) => {
        if (buf.length >= 2) {
          chunks.push(buf.subarray(2));
        }
        if (buf.length < 20) {
          clearTimeout(timer);
          resolveDone();
        }
      };

      notifyChar.on("valuechanged", onChanged);
      await notifyChar.startNotifications();
      await sleep(150);

      for (const frame of framePayload(payload)) {
        await writeChar.writeValue(frame, { type: "request" });
        await sleep(80);
      }

      await done;
      notifyChar.off("valuechanged", onChanged);
      await notifyChar.stopNotifications().catch(() => {});

      const merged = Buffer.concat(chunks);
      return parseTlvPayload(merged);
    } finally {
      await notifyChar?.stopNotifications().catch(() => {});
      await device.disconnect().catch(() => {});
    }
  }
}
