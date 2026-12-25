import { createRequire } from "node:module";
import type { HapAccessories, HapCharacteristic } from "./characteristics.js";

const require = createRequire(import.meta.url);

export type PairingData = Record<string, unknown>;

export interface HapClient {
  getAccessories(): Promise<HapAccessories>;
  getCharacteristics(ids: string[]): Promise<{ characteristics: HapCharacteristic[] }>;
  setCharacteristics(values: Record<string, unknown>): Promise<unknown>;
  subscribeCharacteristics(ids: string[]): Promise<unknown>;
  on(event: string, listener: (...args: unknown[]) => void): void;
  close(): void;
}

interface HapController {
  HttpClient: new (deviceId: string, host: string, port: number, pairing: PairingData) => HapClient;
}

export interface HapAddress {
  host: string;
  port: number;
  deviceId: string;
}

export function createHapClient({ deviceId, host, port }: HapAddress, pairing: PairingData) {
  const { HttpClient } = require("hap-controller") as HapController;
  return new HttpClient(deviceId, host, port, pairing);
}
