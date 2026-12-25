export interface Config {
  port: number;
  apiToken: string;
  cfAccessTeamDomain: string;
  cfAccessAud: string;
  publicDir: string;
  quietHours: string;
  alexaDevice: string;
  alexaCookieFile: string;
  alexaProxyPort: number;
  alexaProxyOwnIp: string;
  alexaAmazonPage: string;
  alexaServiceHost: string;
  alexaLanguage: string;
  mqttUrl: string;
  mqttUsername: string;
  mqttPassword: string;
  doorbellCamera: string;
  doorbellLabel: string;
  doorbellMessage: string;
  jellyfinUrl: string;
  jellyfinApiKey: string;
  realDebridApiToken: string;
  notionApiToken: string;
  notionTasksDatabaseId: string;
  thermostatHost: string;
  thermostatPort: number;
  thermostatDeviceId: string;
  thermostatPairingFile: string;
  thermostatHistoryFile: string;
  scentAutomationFile: string;
  diffuserMac: string;
  alertStateFile: string;
  unifiUrl: string;
  unifiApiKey: string;
  solarUrl: string;
  solarPassword: string;
  solarHistoryFile: string;
  backupUrl: string;
  backupToken: string;
}

function requiredEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

export function loadConfig(): Config {
  return {
    port: Number(process.env.PORT ?? "8080"),
    apiToken: requiredEnv("NOTIFY_API_TOKEN"),
    cfAccessTeamDomain: (process.env.CF_ACCESS_TEAM_DOMAIN ?? "").trim(),
    cfAccessAud: (process.env.CF_ACCESS_AUD ?? "").trim(),
    publicDir: process.env.PUBLIC_DIR ?? "public",
    quietHours: process.env.QUIET_HOURS ?? "22-8",
    alexaDevice: process.env.ALEXA_DEVICE ?? "Nver's Echo",
    alexaCookieFile: process.env.ALEXA_COOKIE_FILE ?? "/data/alexa-auth.json",
    alexaProxyPort: Number(process.env.ALEXA_PROXY_PORT ?? "3456"),
    alexaProxyOwnIp: process.env.ALEXA_PROXY_OWN_IP ?? "localhost",
    alexaAmazonPage: process.env.ALEXA_AMAZON_PAGE ?? "amazon.com",
    alexaServiceHost: process.env.ALEXA_SERVICE_HOST ?? "pitangui.amazon.com",
    alexaLanguage: process.env.ALEXA_LANGUAGE ?? "en-US",
    mqttUrl: process.env.MQTT_URL ?? "mqtt://mosquitto:1883",
    mqttUsername: process.env.MQTT_USERNAME ?? "hub",
    mqttPassword: process.env.MQTT_PASSWORD ?? "",
    doorbellCamera: process.env.DOORBELL_CAMERA ?? "doorbell",
    doorbellLabel: process.env.DOORBELL_LABEL ?? "doorbell",
    doorbellMessage: process.env.DOORBELL_MESSAGE ?? "Someone is at the front door",
    jellyfinUrl: (process.env.JELLYFIN_URL ?? "").trim().replace(/\/+$/, ""),
    jellyfinApiKey: (process.env.JELLYFIN_API_KEY ?? "").trim(),
    realDebridApiToken: (process.env.REALDEBRID_API_TOKEN ?? "").trim(),
    notionApiToken: (process.env.NOTION_API_TOKEN ?? "").trim(),
    notionTasksDatabaseId: (process.env.NOTION_TASKS_DATABASE_ID ?? "").trim(),
    thermostatHost: (process.env.THERMOSTAT_HOST ?? "").trim(),
    thermostatPort: Number(process.env.THERMOSTAT_PORT ?? "80"),
    thermostatDeviceId: (process.env.THERMOSTAT_DEVICE_ID ?? "").trim(),
    thermostatPairingFile: process.env.THERMOSTAT_PAIRING_FILE ?? "/data/homekit-thermostat.json",
    thermostatHistoryFile: process.env.THERMOSTAT_HISTORY_FILE ?? "/data/thermostat-history.json",
    scentAutomationFile: process.env.SCENT_AUTOMATION_FILE ?? "/data/scent-automation.json",
    diffuserMac: (process.env.DIFFUSER_MAC ?? "E0:24:01:B3:70:12").trim().toUpperCase(),
    alertStateFile: process.env.ALERT_STATE_FILE ?? "/data/alerts.json",
    unifiUrl: (process.env.UNIFI_URL ?? "").trim(),
    unifiApiKey: (process.env.UNIFI_API_KEY ?? "").trim(),
    solarUrl: (process.env.SOLAR_URL ?? "").trim(),
    solarPassword: (process.env.SOLAR_PASSWORD ?? "").trim(),
    solarHistoryFile: process.env.SOLAR_HISTORY_FILE ?? "/data/solar-history.json",
    backupUrl: (process.env.BACKUP_URL ?? "").trim(),
    backupToken: (process.env.BACKUP_TOKEN ?? "").trim(),
  };
}
