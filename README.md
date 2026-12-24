# Homelab Cluster

Single-node k3s media & automation cluster on Proxmox.

## Layout

- `apps/hub/` — TypeScript API (`homelab-hub`) for Alexa Echo notifications (REST + MCP), Frigate MQTT doorbell events, and future UI/Expo clients
- `kubernetes/` — k3s platform (`metallb`, `traefik`, `cloudflared`, `intel-gpu-plugin`), workloads (`media`, `automation`), and deploy scripts
- `proxmox/` — OpenTofu VM definitions and Ansible host/Frigate playbooks
- `docs/architecture.md` — Compact overview of the stack, storage, networking, and endpoints

## Quickstart

Requires `kubectl`, `helm`, `kubeconform`, and secrets loaded via `.env` (see `.env.example`, loaded automatically with `direnv`).

```sh
kubernetes/scripts/apply_secrets.sh
kubernetes/scripts/validate.sh
kubernetes/scripts/deploy.sh
```

See [docs/architecture.md](docs/architecture.md) for stack details, [proxmox/README.md](proxmox/README.md) for OpenTofu, [proxmox/ansible/README.md](proxmox/ansible/README.md) for Ansible/Frigate, and [kubernetes/workloads/decypharr/README.md](kubernetes/workloads/decypharr/README.md) for Real-Debrid setup.
