# Homelab k3s Cluster

Minimal homelab setup for media workloads

## Stack

- Platform: MetalLB, Traefik, Cloudflared, Intel GPU device plugin
- Workloads: Radarr, Sonarr, Readarr, Prowlarr, FlareSolverr, Jellyfin, Jellyseerr, Kavita, qBittorrent, Decypharr, Filebrowser
- Notifications: `notify-gateway` at `notify.nverk.me` (namespace `notify`) lets external agents speak on the Echo through Home Assistant with a shared bearer token; `scripts/alexa-notify` does the same from local machines over Tailscale
- Streaming: Decypharr adds Real-Debrid content as symlinks into a FUSE mount, so Sonarr/Radarr can import titles without downloading them
- Network privacy: qBittorrent runs through a Gluetun sidecar using Proton VPN WireGuard and Proton VPN port forwarding
- Hardware transcoding: Jellyfin uses Intel Quick Sync through a GVT-g virtual GPU on zeus, exposed to pods by the Intel GPU device plugin
- Storage:
  - Shared media data on NFS (`media-pv` / `media-pvc`)
  - App config PVCs on k3s `local-path`
- Proxmox: OpenTofu definitions for brownfield VM import under `proxmox/`

## Structure

- `kubernetes/platform/`: infrastructure manifests and top-level platform kustomization
- `kubernetes/workloads/`: media namespace, storage, app manifests, and top-level workload kustomization
- `kubernetes/scripts/apply_secrets.sh`: creates Kubernetes Secrets from local environment variables
- `kubernetes/scripts/render-traefik.sh`: renders the Traefik Helm chart
- `kubernetes/scripts/validate.sh`: renders platform, Traefik, and workload manifests
- `kubernetes/scripts/deploy.sh`: ordered deployment workflow
- `proxmox/scripts/reconcile-k3s-node-dns.sh`: enforces the live k3s node DNS settings through the Proxmox guest agent
- `proxmox/`: Proxmox OpenTofu state and workflow documentation
- `proxmox/ansible/`: Ansible playbook for Proxmox node OS settings (headless display for AMT remote screen, VirGL host libraries, GVT-g on zeus, UPS shutdown via NUT)

## Workflow

Install the command-line tools used by the Kubernetes helper scripts: `kubectl`,
`helm`, and `kubeconform`.

Secrets are supplied from environment variables. With direnv, `.envrc` loads the
ignored local `.env` file automatically; use the variable names in
`.env.example`. You can also export the same variables in your shell directly.
Run `direnv allow` after changing `.envrc`.

```sh
kubernetes/scripts/apply_secrets.sh
kubernetes/scripts/validate.sh
kubernetes/scripts/deploy.sh
```

For the Proxmox workflow, see `proxmox/README.md`.

Traefik is rendered directly with Helm instead of through Kustomize because the
current Kustomize Helm integration calls a Helm v3-only flag and fails with Helm
v4.
