import type {
  BackupStatus,
  AlexaDevicesResponse,
  ClimateStatus,
  CreateTaskRequest,
  DiffuserAction,
  FrigateActivity,
  FrigateSnapshotSummary,
  HubStatus,
  LightState,
  MediaStatus,
  NetworkStatus,
  NotificationLogEntry,
  NotionTask,
  NotifyMode,
  NotifyResponse,
  ScentAutomationConfig,
  SmarthomeActionRequest,
  SmarthomeActionResponse,
  SolarStatus,
  TasksResponse,
  ThermostatControlRequest,
  ThermostatHistoryResponse,
  ThermostatStatus,
  UpdateTaskRequest,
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

export function snapshotUrl({ camera, label, version }: FrigateSnapshotSummary): string {
  const path = [camera, label].map(encodeURIComponent).join("/");
  return `/api/frigate/snapshots/${path}?v=${version}`;
}

export const api = {
  getStatus: () => request<HubStatus>("/api/status"),
  getMedia: () => request<MediaStatus>("/api/media"),
  getNetwork: () => request<NetworkStatus>("/api/network"),
  getSolar: () => request<SolarStatus>("/api/solar"),
  getBackups: () => request<BackupStatus>("/api/backups"),
  triggerScan: () => request<{ status: string }>("/api/media/scan", { method: "POST" }),
  getFrigateActivity: () => request<FrigateActivity>("/api/events"),
  getNotifications: () =>
    request<{ notifications: NotificationLogEntry[] }>("/api/notifications"),
  getAlexaDevices: () => request<AlexaDevicesResponse>("/api/alexa/devices"),
  getLightState: (entityId: string) =>
    request<LightState>(`/api/alexa/smarthome/${encodeURIComponent(entityId)}/light`),
  controlSmarthome: (body: SmarthomeActionRequest) =>
    request<SmarthomeActionResponse>("/api/alexa/smarthome", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  sendNotify: (mode: NotifyMode, message: string, urgent: boolean, device?: string) =>
    request<NotifyResponse>(`/${mode}`, {
      method: "POST",
      body: JSON.stringify({ message, urgent, device }),
    }),
  getTasks: () => request<TasksResponse>("/api/tasks?view=daily"),
  createTask: (body: CreateTaskRequest) =>
    request<{ task: NotionTask }>("/api/tasks", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateTask: (id: string, body: UpdateTaskRequest) =>
    request<{ task: NotionTask }>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  getClimate: () => request<ClimateStatus>("/api/climate"),
  controlThermostat: (body: ThermostatControlRequest) =>
    request<{ thermostat: ThermostatStatus }>("/api/thermostat", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getThermostatHistory: () => request<ThermostatHistoryResponse>("/api/thermostat/history"),
  controlDiffuser: (action: DiffuserAction, durationSeconds?: number) =>
    request<{ status: string; id: string }>("/api/diffuser", {
      method: "POST",
      body: JSON.stringify({ action, durationSeconds }),
    }),
  updateScentAutomation: (body: Partial<ScentAutomationConfig>) =>
    request<{ automation: ScentAutomationConfig }>("/api/diffuser/automation", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
};
