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

export type NotificationSource = "http" | "mcp" | "doorbell" | "alert";

export interface NotificationLogEntry {
  id: string;
  mode: NotifyMode;
  device: string;
  message: string;
  urgent: boolean;
  status: "sent" | "skipped" | "error";
  reason?: string;
  source: NotificationSource;
  timestamp: string;
}

export interface AlexaDevice {
  serialNumber: string;
  name: string;
  family: string;
  online: boolean;
}

export type LightColor =
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "cyan"
  | "blue"
  | "purple"
  | "magenta"
  | "pink";

export type LightWhite = "warm_white" | "soft_white" | "white" | "daylight_white" | "cool_white";

export interface LightFeatures {
  brightness: boolean;
  color: boolean;
  white: boolean;
}

export interface LightState {
  brightness: number | null;
  color: LightColor | null;
  white: LightWhite | null;
}

export type LightSetting =
  | { action: "setBrightness"; brightness: number }
  | { action: "setColor"; color: LightColor }
  | { action: "setColorTemperature"; white: LightWhite };

export interface SmarthomeEntity {
  id: string;
  name: string;
  description: string;
  provider?: string;
  controllable: boolean;
  light?: LightFeatures;
}

export interface AlexaDevicesResponse {
  devices: AlexaDevice[];
  smarthome: SmarthomeEntity[];
}

export type SmarthomeActionRequest = { entityId: string } & (
  | { action: "turnOn" | "turnOff" }
  | LightSetting
);

export interface SmarthomeActionResponse {
  light?: LightState;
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

export interface FrigateSnapshotSummary {
  camera: string;
  label: string;
  version: number;
  receivedAt: string | null;
}

export interface FrigateActivity {
  events: FrigateEventSummary[];
  snapshots: FrigateSnapshotSummary[];
}

export interface JellyfinSession {
  id: string;
  user: string;
  client: string;
  device: string;
  title: string;
  subtitle?: string;
  playMethod: string;
  isPaused: boolean;
  progressPercent: number;
}

export interface MediaStatus {
  jellyfin: {
    configured: boolean;
    online: boolean;
    movieCount: number;
    seriesCount: number;
    episodeCount: number;
    activeSessions: JellyfinSession[];
    error?: string;
  };
  realDebrid: {
    configured: boolean;
    online: boolean;
    username?: string;
    accountType?: string;
    premiumDaysLeft?: number;
    expiration?: string;
    error?: string;
  };
}

export interface NetworkStatus {
  configured: boolean;
  online: boolean;
  error?: string;
  internetUp?: boolean;
  isp?: string | null;
  latencyMs?: number | null;
  internetUptimeSeconds?: number | null;
  downloadBps?: number | null;
  uploadBps?: number | null;
  wifiClients?: number | null;
  wiredClients?: number | null;
  totalClients?: number | null;
  router?: {
    name: string;
    cpuPercent: number | null;
    memoryPercent: number | null;
    uptimeSeconds: number | null;
  };
  speedtest?: { downloadMbps: number; uploadMbps: number; ranAt: string } | null;
}

export interface SolarStatus {
  configured: boolean;
  online: boolean;
  error?: string;
  productionKw: number | null;
  todayKwh: number | null;
  lifetimeKwh: number | null;
  panelCount: number;
  activePanels: number;
  updatedAt?: string;
}

export interface VmBackup {
  id: string;
  name: string;
  count: number;
  latestAt: string;
  stale: boolean;
  failedVerification: boolean;
}

export interface BackupStatus {
  configured: boolean;
  online: boolean;
  error?: string;
  vms: VmBackup[];
  usedBytes: number | null;
  totalBytes: number | null;
}

export interface HubStatus {
  status: "ok";
  userEmail?: string;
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
  alerts: HubAlert[];
  recentEventCount: number;
}

export type TaskPriority = "High" | "Medium" | "Low";
export type TaskStatus = "Not started" | "In progress" | "Done";
export type TaskEffort = "Small" | "Medium" | "Large";

export interface NotionTask {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority | null;
  effort: TaskEffort | null;
  dueDate: string | null;
  plannedDay: string | null;
  blocked: boolean;
  blockerReason: string | null;
  description: string | null;
  url: string;
}

export interface TasksResponse {
  configured: boolean;
  online: boolean;
  databaseUrl?: string;
  tasks: NotionTask[];
  error?: string;
}

export interface CreateTaskRequest {
  title: string;
  priority?: TaskPriority;
  dueDate?: string;
  plannedDay?: string;
  description?: string;
}

export interface UpdateTaskRequest {
  status?: TaskStatus;
  priority?: TaskPriority | null;
}

export type HvacMode = "off" | "heat" | "cool" | "auto";
export type HvacAction = "idle" | "heating" | "cooling";

export interface ThermostatStatus {
  configured: boolean;
  online: boolean;
  name: string;
  host: string;
  currentTempF: number | null;
  targetTempF: number | null;
  mode: HvacMode;
  action: HvacAction;
  updatedAt?: string;
  error?: string;
}

export type ThermostatChangeSource = "hub" | "external";

export type ThermostatEvent = { at: string } & (
  | { kind: "mode"; from: HvacMode; to: HvacMode; source: ThermostatChangeSource }
  | { kind: "target"; from: number; to: number; source: ThermostatChangeSource }
  | {
      kind: "action";
      from: HvacAction;
      to: HvacAction;
      currentTempF: number | null;
      ranSeconds: number | null;
    }
);

export interface ThermostatHistoryResponse {
  events: ThermostatEvent[];
}

export interface ThermostatControlRequest {
  mode?: HvacMode;
  targetTempF?: number;
}

export type DiffuserAction = "on" | "off" | "burst" | "refresh";

export interface DiffuserCommandRequest {
  id?: string;
  action: DiffuserAction;
  durationSeconds?: number;
}

export interface DiffuserCommandResult {
  id: string;
  action: DiffuserAction;
  ok: boolean;
  error?: string;
}

export interface DiffuserStatus {
  online: boolean;
  bridgeOnline: boolean;
  name: string;
  mac: string;
  power: boolean | null;
  fan: boolean | null;
  oilPercent: number | null;
  pcbaVersion?: string;
  firmwareVersion?: string;
  burstActive: boolean;
  burstEndsAt?: string | null;
  bridgeHost?: string;
  updatedAt?: string;
  error?: string;
  lastCommand?: DiffuserCommandResult;
}

export interface ScentAutomationConfig {
  enabled: boolean;
  burstSeconds: number;
  cooldownMinutes: number;
  respectQuietHours: boolean;
  lastTriggeredAt: string | null;
  lastTriggerReason: string | null;
}

export type HubAlertKind = "bridge-offline" | "low-oil" | "backup";

export interface HubAlert {
  kind: HubAlertKind;
  message: string;
}

export interface ClimateStatus {
  thermostat: ThermostatStatus;
  diffuser: DiffuserStatus;
  automation: ScentAutomationConfig;
}
