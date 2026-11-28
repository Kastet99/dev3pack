#!/bin/sh
# Runs the ChainApi end-to-end check on a throwaway local validator, then stops it.
# Usage (from the repo root): scripts/heavy.sh chain/scripts/e2e.sh
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
id=7eBjtg2vFwWPhCKpc76Wdz292iY1zLJM8SbjQwJEJrsT
ledger=$(mktemp -d)
solana-test-validator --ledger "$ledger" --reset --quiet --bind-address 127.0.0.1 \
  --limit-ledger-size 10000 --bpf-program "$id" "$root/chain/target/deploy/arena.so" >"$ledger.log" 2>&1 &
validator=$!
# `|| true`: the stopped validator's status must not replace the test result.
trap 'kill $validator 2>/dev/null || true; wait $validator 2>/dev/null || true; rm -rf "$ledger" "$ledger.log"' EXIT
trap 'exit 130' INT TERM
tries=0
until solana cluster-version --url http://127.0.0.1:8899 >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -gt 90 ]; then tail -20 "$ledger.log" >&2; exit 1; fi
  perl -e 'select(undef,undef,undef,1)'
done
cd "$root/apps/web"
node_modules/.bin/jiti src/lib/chain/e2e.local.ts
