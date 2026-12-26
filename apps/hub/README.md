# Homelab Hub

A small, self-hosted dashboard and automation hub. The core handles sign-in, settings, MQTT, storage
and notifications. Everything that talks to a device or service is a plugin, in one folder.

It is meant for people who are happy to edit a config file and a bit of TypeScript.

## Layout

| Path | What is in it |
|---|---|
| `server/` | The core. It knows nothing about specific devices. |
| `server/sdk.ts` | Everything a plugin's server side can use. |
| `web/` | The dashboard shell: sections, header, alerts, shared components and hooks. |
| `web/sdk.ts` | Everything a plugin's cards can use. |
| `plugins/<id>/` | One integration: device code, cards, types and tests. |
| `hub.example.yaml` | A starting point for your `hub.yaml`. |

## Run it

```sh
pnpm install
cp hub.example.yaml hub.yaml          # then edit it
pnpm build
HUB_API_TOKEN=change-me MQTT_PASSWORD=... JELLYFIN_API_KEY=... pnpm start
```

`HUB_CONFIG` points to a config file elsewhere. In the container image it is `/etc/hub/hub.yaml`:

```sh
docker build -t homelab-hub .
docker run -p 8080:8080 --env-file secrets.env \
  -v ./hub.yaml:/etc/hub/hub.yaml:ro -v ./data:/data homelab-hub
```

Set `dataDir: /data` there. The data folder must be writable by user 1000.

Every request needs `Authorization: Bearer <apiToken>` or a Cloudflare Access sign-in. For local
work, `DEV_BYPASS_AUTH=true pnpm start` turns that off, and `pnpm dev:web` serves the dashboard with
live reload.

## Settings

- A plugin runs only if it is listed under `plugins:` in `hub.yaml`. Cards appear in that order
  within their section.
- `${NAME}` is replaced by an environment variable, so secrets stay out of the file.
- Each plugin's settings are the `settings` schema at the top of its `server.ts`.
- A plugin with wrong settings shows an error on the dashboard. The rest of the hub keeps working.

## Included plugins

| Plugin | Talks to | Notes |
|---|---|---|
| `alexa` | Speaks and announces on Echo speakers | Uses an unofficial API. [Sign-in](plugins/alexa/README.md) |
| `frigate` | Frigate over MQTT | Can announce a doorbell |
| `homekit-thermostat` | A HomeKit thermostat on your network | Fahrenheit only. [Pairing](plugins/homekit-thermostat/README.md) |
| `matter` | Matter lights and blinds, through a Matter server | [Adding devices](plugins/matter/README.md) |
| `media` | Jellyfin, and optionally Real-Debrid | |
| `notion-tasks` | A Notion tasks database | Expects the property names in `tasks.ts` |
| `proxmox-backup` | Proxmox Backup Server | A read-only token is enough |
| `sunpower` | A SunPower PVS6 solar monitor | |
| `unifi` | A UniFi router | Read-only |
| `vangogh-diffuser` | A Vangogh Bluetooth scent diffuser | Needs the program in `bridge/` near the diffuser |

`sunpower`, `unifi` and `proxmox-backup` use HTTPS with self-signed certificates. Save the
certificates in one PEM file and set `NODE_EXTRA_CA_CERTS` to its path.

## Write a plugin

Create `plugins/<id>/` and list `<id>` in `hub.yaml`. There is nothing else to register.

- `.ts` files run on the server, `.tsx` files run in the browser.
- Import only your own files, `server/sdk`, `web/sdk` and npm packages. A test enforces this.
- Leave out `web.tsx` if the plugin has no card.

`plugins/weather/types.ts`

```ts
export interface Weather {
  temperature: number | null;
}
```

`plugins/weather/server.ts`

```ts
import { definePlugin, z } from "../../server/sdk.js";
import type { Weather } from "./types.js";

export default definePlugin({
  settings: z.strictObject({ url: z.url() }),

  setup({ settings, every }) {
    let weather: Weather = { temperature: null };

    every(10 * 60_000, async () => {
      const response = await fetch(settings.url);
      weather = (await response.json()) as Weather;
    });

    return {
      routes: (app) => app.get("/status", (c) => c.json(weather)),
      alerts: () => ((weather.temperature ?? 0) > 38 ? ["It is very hot outside."] : []),
    };
  },
});
```

`plugins/weather/web.tsx`

```tsx
import { CloudSun } from "lucide-react";
import { Card, pluginApi, Tile, usePolling, type PluginUi } from "../../web/sdk";
import type { Weather } from "./types.js";

const getStatus = () => pluginApi("weather").get<Weather>("status");

function WeatherCard() {
  const { data, error } = usePolling(getStatus, 60_000);
  return (
    <Card icon={CloudSun} title="Weather" error={error}>
      <strong className="stat-value">{data?.temperature ?? "—"}°</strong>
    </Card>
  );
}

function WeatherTile() {
  const { data } = usePolling(getStatus, 60_000);
  return <Tile icon={CloudSun} label="Weather" value={`${data?.temperature ?? "—"}°`} />;
}

export default {
  icon: CloudSun,
  section: "devices",
  cards: [WeatherCard],
  tiles: [WeatherTile],
} satisfies PluginUi;
```

`section` picks the page that holds the cards: `overview`, `devices`, `cameras`, `media` or `system`.
The list is in `web/sections.ts`, and a page without cards is hidden. `tiles` are optional summaries
on the overview that lead to that page. Pass a function defined outside the component to
`usePolling`, because the last answer is remembered for each function.

### What `setup` receives

| Name | Use |
|---|---|
| `settings` | Your validated settings |
| `every(ms, task)` | Run a task now and then repeatedly. Failures are logged, and runs never overlap |
| `store(name)` | Keep JSON in `<dataDir>/<id>-<name>.json` |
| `mqtt` | `subscribe` and `publish` |
| `events` | Send events to, and receive them from, other plugins. The list is in `server/events.ts` |
| `notify(...)` | Speak through whichever plugin provides a speaker |
| `inQuietHours()` | Whether quiet hours are active |
| `log` | Log lines prefixed with the plugin's id |

### What `setup` can return

All of these are optional: `routes` (served under `/api/plugins/<id>/`), `alerts`, `pill` (a status on
the System page, and in the header when it is a problem), `speaker`, `tools` (for AI agents, served at `/mcp`) and `stop`.

## Check your changes

```sh
pnpm -r typecheck && pnpm -r build && pnpm -r test
```
