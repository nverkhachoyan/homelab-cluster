import type {
  AlexaDevice,
  FrigateEventSummary,
  HubStatus,
  MediaStatus,
  NotificationLogEntry,
  NotifyMode,
  NotifyResponse,
  SmarthomeEntity,
} from "@hub/shared";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (HTTP ${res.status})`);
  }
  return data;
}

export const api = {
  getStatus: () => request<HubStatus>("/api/status"),
  getMedia: () => request<MediaStatus>("/api/media"),
  triggerScan: () => request<{ status: string }>("/api/media/scan", { method: "POST" }),
  getEvents: () => request<{ events: FrigateEventSummary[] }>("/api/events"),
  getNotifications: () =>
    request<{ notifications: NotificationLogEntry[] }>("/api/notifications"),
  getAlexaDevices: () =>
    request<{ devices: AlexaDevice[]; smarthome: SmarthomeEntity[] }>("/api/alexa/devices"),
  setSmarthomePower: (entityId: string, action: "turnOn" | "turnOff") =>
    request<{ status: string }>("/api/alexa/smarthome", {
      method: "POST",
      body: JSON.stringify({ entityId, action }),
    }),
  sendNotify: (mode: NotifyMode, message: string, urgent: boolean, device?: string) =>
    request<NotifyResponse>(`/${mode}`, {
      method: "POST",
      body: JSON.stringify({ message, urgent, device }),
    }),
};
