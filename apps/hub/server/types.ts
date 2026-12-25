export interface HubAlert {
  plugin: string;
  message: string;
}

export type Tone = "ok" | "warn" | "err" | "muted";

export interface StatusPill {
  text: string;
  tone: Tone;
}

export interface PluginStatus {
  id: string;
  error?: string;
  pill?: StatusPill;
}

export interface HubLink {
  label: string;
  url: string;
}

export interface HubStatus {
  title: string;
  userEmail?: string;
  uptimeSeconds: number;
  quietHours: { range: string; active: boolean };
  mqttConnected: boolean | null;
  links: HubLink[];
  plugins: PluginStatus[];
  alerts: HubAlert[];
}

export type NotifyMode = "speak" | "announce";

export interface NotifyRequest {
  mode: NotifyMode;
  message: string;
  urgent?: boolean;
  device?: string;
}

export interface NotifyResponse {
  status: "sent" | "skipped";
  reason?: string;
}

export interface NotificationLogEntry {
  id: string;
  mode: NotifyMode;
  device: string;
  message: string;
  urgent: boolean;
  status: "sent" | "skipped" | "error";
  reason?: string;
  source: string;
  timestamp: string;
}
