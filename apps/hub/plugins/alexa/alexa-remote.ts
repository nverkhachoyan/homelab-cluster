import type { EventEmitter } from "node:events";
import { createRequire } from "node:module";

export interface AlexaInitOptions {
  cookie?: unknown;
  proxyOnly?: boolean;
  proxyOwnIp?: string;
  proxyPort?: number;
  proxyLogLevel?: string;
  amazonPage?: string;
  alexaServiceHost?: string;
  acceptLanguage?: string;
  amazonPageProxyLanguage?: string;
  useWsMqtt?: boolean;
  cookieRefreshInterval?: number;
  bluetooth?: boolean;
  logger?: (...args: unknown[]) => void;
}

export interface AlexaRawDevice {
  serialNumber: string;
  accountName: string;
  deviceFamily: string;
  online: boolean;
  capabilities?: string[];
}

export interface AlexaSmarthomeRawEntity {
  id: string;
  displayName?: string;
  description?: string;
  supportedOperations?: string[];
  providerData?: {
    deviceType?: string;
  };
}

export interface AlexaRemote extends EventEmitter {
  cookieData?: unknown;
  serialNumbers?: Record<string, AlexaRawDevice>;

  init(
    options: AlexaInitOptions,
    callback: (err?: Error | null) => void,
    refreshCallback?: (err?: Error | null) => void,
  ): void;

  find(serialOrName: string): AlexaRawDevice | undefined;

  sendSequenceCommand(
    serialOrName: string | AlexaRawDevice,
    command: "speak" | "announcement" | "ssml" | "volume",
    value: string | number,
    callback?: (err?: Error | null, data?: unknown) => void,
  ): void;

  getSmarthomeEntities(
    callback: (err?: Error | null, data?: AlexaSmarthomeRawEntity[]) => void,
  ): void;

  querySmarthomeDevices(
    entityIds: string | string[],
    entityType: "APPLIANCE" | "GROUP" | "ENTITY",
    callback?: (err?: Error | null, data?: unknown) => void,
  ): void;

  executeSmarthomeDeviceAction(
    entityIds: string | string[],
    parameters: Record<string, unknown>,
    entityType: "APPLIANCE" | "GROUP",
    callback?: (err?: Error | null, data?: unknown) => void,
  ): void;

  stop(): void;
}

const require = createRequire(import.meta.url);
const AlexaRemoteClient = require("alexa-remote2") as new () => AlexaRemote;

export function createAlexaRemote(): AlexaRemote {
  return new AlexaRemoteClient();
}
