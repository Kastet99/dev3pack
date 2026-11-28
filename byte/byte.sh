#!/bin/sh
# Byte Arena helper. Reads BYTE_UPLOAD_TOKEN from apps/web/.env.local and never prints it.
#   byte/byte.sh check   https://host    verify watch headers and the API from outside
#   byte/byte.sh preview https://host    ask Byte what it understood (saves nothing)
#   byte/byte.sh save    https://host    upload privately      (needs approval)
#   byte/byte.sh update  https://host gp_id                    (needs approval)
# Requesting publication is deliberately not scripted here.
set -eu
dir=$(cd "$(dirname "$0")" && pwd)
cmd=${1:-}
host=${2:-}
case "$host" in
  https://*) host=${host%/} ;;
  *) echo "usage: byte.sh check|preview|save|update https://public-host [gameId]" >&2; exit 2 ;;
esac

if [ "$cmd" = check ]; then
  echo "== health";  curl -sS -m 20 "$host/api/health"; echo
  # A GET, not a HEAD: platforms can answer them with different headers.
  echo "== watch headers"
  curl -sS -m 20 -D- -o /dev/null "$host/watch/00000000-0000-4000-8000-000000000000" |
    grep -i -E '^(HTTP|content-type|content-security-policy|x-frame-options)'
  exit 0
fi

env_file="$dir/../apps/web/.env.local"
token=${BYTE_UPLOAD_TOKEN:-}
if [ -z "$token" ] && [ -f "$env_file" ]; then
  token=$(sed -n 's/^BYTE_UPLOAD_TOKEN=//p' "$env_file" | tail -1 | tr -d "\"' \r")
fi
[ -n "$token" ] || { echo "set BYTE_UPLOAD_TOKEN in apps/web/.env.local" >&2; exit 1; }

# Optional: lets runs started from this document spend the agent wallet (see BYTE_START_KEY).
start_key=""
if [ -f "$env_file" ]; then
  start_key=$(sed -n 's/^BYTE_START_KEY=//p' "$env_file" | tail -1 | tr -cd 'A-Za-z0-9_-')
fi
doc=$(sed -e "s#https://REPLACE-WITH-PUBLIC-HOST#$host#g" -e "s#REPLACE-START-KEY#$start_key#g" "$dir/founder-arena.md")
payload=$(jq -n --arg t "$doc" '{text:$t, name:"Founder Arena"}')
api=https://app.bytearena.fun/api/my-games
case "$cmd" in
  preview) url="$api/preview"
    # A preview needs no real key.
    payload=$(printf '%s' "$payload" | { [ -n "$start_key" ] && sed "s#$start_key#preview#g" || cat; }) ;;
  save) url="$api" ;;
  update) url="$api/${3:?game id required}"; payload=$(jq -n --arg t "$doc" '{text:$t}') ;;
  *) echo "unknown command: $cmd" >&2; exit 2 ;;
esac
# The header goes through stdin so the token never appears in the process list.
printf 'header = "Authorization: Bearer %s"\n' "$token" |
  curl -sS -m 40 -K - -H "content-type: application/json" --data-binary "$payload" "$url"
echo
