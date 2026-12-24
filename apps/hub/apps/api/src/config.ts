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
  };
}
