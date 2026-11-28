#!/bin/sh
# One heavy build at a time on this 8 GB Mac. Usage: scripts/heavy.sh <command> [args...]
lock=/tmp/founder-arena-heavy.lock
until mkdir "$lock" 2>/dev/null; do
  pid=$(cat "$lock/pid" 2>/dev/null)
  if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
    rm -rf "$lock"
    continue
  fi
  echo "heavy.sh: waiting for: $(cat "$lock/cmd" 2>/dev/null)"
  sleep 15
done
trap 'rm -rf "$lock"' EXIT
trap 'exit 130' INT TERM
echo $$ > "$lock/pid"
echo "$*" > "$lock/cmd"
nice -n 10 "$@"
