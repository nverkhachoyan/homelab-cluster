#!/usr/bin/env bash
set -euo pipefail

target="${1:?usage: bundle.sh <target-dir>}"
hub_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"

cd "$hub_root"
pnpm --filter ble-bridge build
pnpm --filter ble-bridge deploy --prod "$target"
