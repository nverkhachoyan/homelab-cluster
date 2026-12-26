# Homelab Architecture

Compact reference for the cluster layout, workloads, storage, and networking.

## Infrastructure (Proxmox)

Five-node Proxmox cluster (`zeus` `.11`, `poseidon` `.12`, `athena` `.13`, `hera` `.14`, `apollo` `.15` on `192.168.1.0/24`) managed via OpenTofu (`proxmox/`) and Ansible (`proxmox/ansible/`):

- **`zeus` (`192.168.1.11`)**: `k3s-server-01` (`192.168.1.21`, 4 vCPU, 16 GB RAM, Intel GVT-g vGPU `i915-GVTg_V5_4` for Quick Sync), NUT UPS server, and `pfsense` (retired and powered off after moving to the UniFi Dream Router 7).
- **`poseidon` (`192.168.1.12`)**: `frigate` NVR VM (`192.168.1.22`, whole-iGPU passthrough for OpenVINO detection, doorbell webhook + face recognition, accessible over Tailscale).
- **`hera` (`192.168.1.14`)**: `akademos` general VM (`192.168.1.23`).
- **`apollo` (`192.168.1.15`)**: `home-assistant` VM (retired and powered off as a temporary fallback).

## Kubernetes (`k3s-server-01`)

### Platform (`kubernetes/platform/`)
- **Cloudflared**: Wildcard tunnel `*.nverk.me` → `traefik.traefik.svc.cluster.local:80`.
- **Traefik**: Ingress controller (rendered with Helm via `kubernetes/scripts/render-traefik.sh` because Kustomize's Helm plugin fails with Helm v4).
- **MetalLB**: L2 pool `192.168.1.40–192.168.1.49` for Traefik LAN access (`192.168.1.40`).
- **Intel GPU Plugin**: Exposes `gpu.intel.com/i915` to Jellyfin for Quick Sync transcoding.

### Media (`namespace: media`)
Real-Debrid-only streaming pipeline—no local torrenting or NFS:
- **Request → Fetch → Stream**: `Jellyseerr` → `Radarr` / `Sonarr` + `Prowlarr` → `Decypharr` (Real-Debrid FUSE mount at `/mnt/debrid/rd` + symlink tree) → `Jellyfin`.
- All pods run on `k3s-server-01`; consumers mount `/mnt/debrid` read-only with `HostToContainer` propagation so remounts survive Decypharr restarts.

### Automation (`namespace: automation`)
- **Mosquitto**: Authenticated MQTT broker (`mosquitto:1883` in-cluster, `NodePort 31883` at `192.168.1.21:31883` for Frigate).
- **`homelab-hub`** (`apps/hub`): Node 24 + TypeScript + Hono API (`ghcr.io/nverkhachoyan/homelab-hub`, auto-built via `.github/workflows/build-hub.yml`):
  - A small core loads plugins from `apps/hub/plugins/`. `kubernetes/workloads/automation/hub/hub.yaml` lists the enabled plugins and their settings; secrets come from `automation-secrets`. See `apps/hub/README.md`.
  - Serves `notify.nverk.me` (`/speak`, `/announce`, `/mcp`, quiet hours `22-8`) and `hub.nverk.me` (dashboard, `/api/status`, `/api/plugins/<id>/…`).
  - Uses `alexa-remote2` with a persisted cookie (`/data/alexa-auth.json`) for Echo TTS/announcements and Alexa-paired smarthome discovery.
  - Subscribes to `frigate/events` on Mosquitto to announce front doorbell rings on the Echo, and keeps the latest `frigate/+/+/snapshot` images in memory for the dashboard.
  - Controls the Honeywell thermostat over HomeKit and sends the attic diffuser a scent burst when heating or cooling starts. The cooldown starts only after the bridge confirms the burst.
  - Records every thermostat mode, target and on/off change, and whether the hub requested it, in `/data/homekit-thermostat-history.json`.
  - Reads internet, traffic and device-count stats from the Dream Router's local API (`UNIFI_API_KEY`); it never changes router settings.
  - Reads the SunPower PVS6 solar monitor every 5 minutes and keeps daily totals plus 3 days of samples in `/data/sunpower-history.json`. The PVS6 has a fixed IP (`192.168.1.235`) in UniFi.
  - Shows backup status with a token that can only list backups, and warns when a VM has had no backup for 36 hours.
  - Trusts only the certificates in `kubernetes/workloads/automation/hub/device-certs.pem` for the router, PVS6 and backup server. Update that file when one of them changes.
  - Controls the blinds and bed light through the Matter server on `matter-pi`, without Alexa or the internet.
- **`matter-pi`** (`192.168.1.16`, Raspberry Pi 4): Runs the Matter server outside the cluster, set up by `proxmox/ansible/matter.yml`.
  - The server has no login, so its firewall accepts port 5580 only from `k3s-server-01`. Every pod there shares that address.
  - Thread devices still connect through the Echo's Thread radio, so the Echo must stay on until the Pi has its own.
- **`ble-bridge`** (`apps/hub/plugins/vangogh-diffuser/bridge`): Runs outside the cluster, on one machine within Bluetooth range of the diffuser.
  - Topics: `diffuser/vangogh/cmd` (commands), `diffuser/vangogh/state` (retained state and last command result), `diffuser/vangogh/bridge` (retained `online`/`offline`, set to `offline` by the broker if the bridge disappears).
  - Bursts are saved to disk, so a restart still turns the diffuser off on time; a failed auto-off is retried until it works.
  - `hal9000`: `apps/hub/plugins/vangogh-diffuser/bridge/scripts/install-user-service.sh` installs or updates a systemd user service. It runs only while that user is logged in.
  - `athena`: the `ble_bridge` Ansible role, once an antenna reaches the attic. Stop the `hal9000` service first; two bridges would both act on every command.

## Storage (`k3s-server-01`)

- **32 GB root disk (`/`)**: OS and k3s `local-path-wffc` PVCs for app configs (`jellyfin`, `jellyseerr`, `radarr`, `sonarr`, `prowlarr`, `decypharr`, `hub`).
- **100 GB data disk (`/mnt/longhorn/`)**: Shared local symlink tree (`/mnt/longhorn/media`, mounted at `/data`), Decypharr read cache (`/mnt/longhorn/decypharr-cache`, 40 GB cap), and Jellyfin transcode cache (`/mnt/longhorn/jellyfin-cache`).

## Backups

Proxmox Backup Server runs on `athena` (`https://192.168.1.13:8007`) with a 110 GB volume, set up by `proxmox/ansible/backups.yml`:
- `k3s-server-01`, `akademos` and `frigate` are backed up nightly at 02:30; Frigate's recordings disk is excluded.
- The Matter server's pairing keys are copied from `matter-pi` nightly at 02:00 as `host/matter-pi`. Without them every Matter device has to be paired again.
- Keeps 7 daily, 4 weekly and 3 monthly backups. Backups are verified every Sunday.
- To restore, open `athena-backups` in the Proxmox UI, pick a backup and choose Restore (whole VM) or File Restore.

## Endpoints

| Hostname / Address | Target | Notes |
|---|---|---|
| `tv.nverk.me`, `jellyfin.nverk.me` | Jellyfin | Shared externally; Quick Sync transcoding |
| `requests.nverk.me`, `jellyseerr.nverk.me` | Jellyseerr | Media requests |
| `radarr.nverk.me`, `sonarr.nverk.me`, `prowlarr.nverk.me` | `*arr` stack | Media management |
| `notify.nverk.me`, `hub.nverk.me` | `homelab-hub` | Bearer-auth (`NOTIFY_API_TOKEN`) except `/healthz` |
| `192.168.1.21:31883` (LAN) | Mosquitto | Frigate MQTT ingest |
| `kubectl -n media port-forward svc/decypharr 8282:8282` | Decypharr | Cluster-internal UI |
