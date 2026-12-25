// Reverse-engineered from the Aroma360 Android app: an unencrypted BLE service carrying TLV
// "data points" (DPs), split into 20-byte frames of [message id, 1-based index, up to 18 bytes].
export const LOCAL_SERVICE_UUID = "0000ee01-0000-1000-8000-00805f9b34fb";
export const LOCAL_NOTIFY_UUID = "0000ee02-0000-1000-8000-00805f9b34fb";
export const LOCAL_WRITE_UUID = "0000ee03-0000-1000-8000-00805f9b34fb";

const FRAME_DATA_BYTES = 18;
const HEADER_BYTES = 2;
const DP_POWER = 1;
const DP_FAN = 2;
const DP_VERSIONS = 5;
const DP_NAME = 6;
const DP_OIL = 8;
const BOOLEAN_TYPES = new Set([0x01, 0x11]);
const VARIABLE_LENGTH_TYPES = new Set([0xaf, 0xbf]);

export interface VangoghState {
  name: string;
  power: boolean | null;
  fan: boolean | null;
  oilPercent: number | null;
  pcbaVersion?: string;
  firmwareVersion?: string;
}

export function framePayload(
  payload: Buffer,
  msgId = Math.floor(Math.random() * 254) + 1,
): Buffer[] {
  const chunks: Buffer[] = [];
  for (let offset = 0; offset < payload.length; offset += FRAME_DATA_BYTES) {
    const slice = payload.subarray(offset, offset + FRAME_DATA_BYTES);
    chunks.push(Buffer.concat([Buffer.from([msgId & 0xff, chunks.length + 1]), slice]));
  }
  if (payload.length === 0 || payload.length % FRAME_DATA_BYTES === 0) {
    chunks.push(Buffer.from([msgId & 0xff, chunks.length + 1]));
  }
  return chunks;
}

export function buildStatusQueryPayload(): Buffer {
  return Buffer.from([0x00]);
}

export function buildPowerPayload(on: boolean): Buffer {
  return Buffer.from([0xff, 0x01, 0x00, 0x01, 0x01, on ? 0x01 : 0x00]);
}

function readOilPercent(data: Buffer): number | null {
  if (data.length === 2) return data[1];
  if (data.length < 13) return null;
  const capacity = data.readUInt16BE(1);
  const remaining = data.readUInt16BE(5);
  return capacity > 0 ? Math.round((remaining * 100) / capacity) : null;
}

function applyVariableDataPoint(state: VangoghState, dp: number, data: Buffer): void {
  if (dp === DP_FAN && data.length >= 3) {
    state.fan = data[2] > 0;
  } else if (dp === DP_VERSIONS && data.length >= 8) {
    const [pcba, firmware] = data.toString("ascii").replace(/\0/g, "").trim().split(/\s+/);
    if (pcba) state.pcbaVersion = pcba;
    if (firmware) state.firmwareVersion = firmware;
  } else if (dp === DP_NAME) {
    const name = data.subarray(0, 16).toString("utf8").replace(/\0+$/, "").trim();
    if (name) state.name = name;
  } else if (dp === DP_OIL) {
    state.oilPercent = readOilPercent(data);
  }
}

export function parseTlvPayload(buf: Buffer): VangoghState {
  const state: VangoghState = { name: "Vangogh 2.0", power: null, fan: null, oilPercent: null };
  let offset = HEADER_BYTES;

  while (offset + 3 <= buf.length) {
    const dp = buf.readUInt16BE(offset);
    const type = buf[offset + 2];
    offset += 3;

    if (BOOLEAN_TYPES.has(type)) {
      if (offset + 1 > buf.length) break;
      if (dp === DP_POWER) state.power = buf[offset] === 1;
      offset += 1;
    } else if (VARIABLE_LENGTH_TYPES.has(type)) {
      if (offset + 2 > buf.length) break;
      const length = buf.readUInt16BE(offset);
      offset += 2;
      if (offset + length > buf.length) break;
      applyVariableDataPoint(state, dp, buf.subarray(offset, offset + length));
      offset += length;
    } else {
      break;
    }
  }

  return state;
}
