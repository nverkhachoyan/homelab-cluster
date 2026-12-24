export type NotifyMode = "speak" | "announce";

export interface NotifyRequest {
  message: string;
  urgent?: boolean;
  device?: string;
}

export interface NotifyResponse {
  status: "sent" | "skipped";
  reason?: string;
}

export interface AlexaDevice {
  serialNumber: string;
  name: string;
  family: string;
  online: boolean;
}

export interface SmarthomeEntity {
  id: string;
  name: string;
  description: string;
  provider?: string;
}

export interface FrigateEventSummary {
  id: string;
  type: string;
  camera: string;
  label: string;
  subLabel?: string | null;
  receivedAt: string;
  announced: boolean;
}

export interface HubStatus {
  status: "ok";
  uptimeSeconds: number;
  quietHours: string;
  inQuietHours: boolean;
  alexa: {
    state: "initializing" | "waiting_proxy" | "ready" | "error";
    deviceCount: number;
    defaultDevice: string;
    lastError?: string;
  };
  mqtt: {
    connected: boolean;
    brokerUrl: string;
  };
  recentEventCount: number;
}
