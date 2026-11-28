#!/bin/sh
# Copy canonical contracts into each app that exists.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
for app in web mobile; do
  [ -f "$root/apps/$app/package.json" ] || continue
  mkdir -p "$root/apps/$app/src/contracts"
  cp "$root/contracts/api.ts" "$root/contracts/fixtures.ts" "$root/apps/$app/src/contracts/"
  echo "synced -> apps/$app/src/contracts"
done
