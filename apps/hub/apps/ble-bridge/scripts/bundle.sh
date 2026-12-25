#!/usr/bin/env bash
set -euo pipefail

target="${1:?usage: bundle.sh <target-dir>}"
hub_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"

cd "$hub_root"
pnpm --filter @hub/shared --filter @hub/ble-bridge build
pnpm --filter @hub/ble-bridge deploy --prod "$target"
