#!/usr/bin/env bash
set -euo pipefail

bridge_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
install_dir="$HOME/.local/share/ble-bridge"
env_file="$HOME/.config/ble-bridge.env"
staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT

"$bridge_root/scripts/bundle.sh" "$staging/bundle"

if [[ ! -f "$env_file" ]]; then
  password="$(kubectl -n automation get secret automation-secrets \
    -o jsonpath='{.data.mqtt_hub_password}' | base64 -d)"
  [[ -n "$password" ]] || { echo "mqtt_hub_password is empty" >&2; exit 1; }
  mkdir -p "$(dirname "$env_file")"
  (umask 077 && printf 'MQTT_PASSWORD="%s"\n' "$password" > "$env_file")
fi

mkdir -p "$install_dir"
rsync -a --delete "$staging/bundle/" "$install_dir/"
install -D -m 644 "$bridge_root/systemd/ble-bridge.service" \
  "$HOME/.config/systemd/user/ble-bridge.service"
systemctl --user daemon-reload
systemctl --user enable ble-bridge.service
systemctl --user restart ble-bridge.service
