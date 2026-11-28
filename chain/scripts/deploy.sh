#!/bin/sh
# Deploys (or upgrades) the arena program on DEVNET with the keys in chain/keys.
# Build first: ../scripts/heavy.sh anchor build
# Usage: chain/scripts/deploy.sh
set -eu
cd "$(dirname "$0")/.."
url=https://api.devnet.solana.com
deployer=keys/deployer.json
[ -f target/deploy/arena.so ] || { echo "build first: scripts/heavy.sh anchor build" >&2; exit 1; }
[ -f keys/arena-program.json ] || { echo "missing keys/arena-program.json" >&2; exit 1; }
# A fixed buffer lets a failed deploy resume, and no recovery phrase gets printed.
[ -f keys/buffer.json ] || solana-keygen new --silent --no-bip39-passphrase -o keys/buffer.json >/dev/null
chmod 600 keys/buffer.json

# Writes go straight to validators (TPU): the public RPC rate-limits them (HTTP 429).
# A deploy resumes from the buffer, so it is retried with a growing pause.
deploy() {
  solana program deploy target/deploy/arena.so \
    --url "$url" \
    --keypair "$deployer" --fee-payer "$deployer" --upgrade-authority "$deployer" \
    --program-id keys/arena-program.json \
    --buffer keys/buffer.json \
    --with-compute-unit-price 10000 --max-sign-attempts 30
}
attempt=1
until deploy; do
  [ "$attempt" -lt 6 ] || { echo "deploy failed after $attempt attempts; run again to resume" >&2; exit 1; }
  echo "attempt $attempt failed; retrying in $((attempt * 30))s" >&2
  sleep $((attempt * 30))
  attempt=$((attempt + 1))
done

# The server pays claim fees and rent from the operator wallet.
operator=$(solana-keygen pubkey keys/operator.json)
low=$(solana balance "$operator" --url "$url" --lamports | awk '{print ($1 < 200000000) ? 1 : 0}')
if [ "$low" = 1 ]; then
  solana transfer "$operator" 0.5 --url "$url" --keypair "$deployer" --fee-payer "$deployer" \
    --allow-unfunded-recipient --commitment confirmed ||
    echo "operator top-up failed; fund $operator by hand" >&2
fi
solana program show "$(solana-keygen pubkey keys/arena-program.json)" --url "$url"
