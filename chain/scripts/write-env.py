#!/usr/bin/env python3
"""Adds the chain settings to apps/web/.env.local without printing secrets.

Only these three keys are touched, and a non-empty value is never replaced.
Usage: python3 -I chain/scripts/write-env.py
"""
import json
import os
import pathlib

chain = pathlib.Path(__file__).resolve().parents[1]
env = chain.parent / "apps" / "web" / ".env.local"


def keypair(name):
    return json.dumps(json.loads((chain / "keys" / f"{name}.json").read_text()), separators=(",", ":"))


idl = json.loads((chain.parent / "apps/web/src/lib/chain/arena.idl.json").read_text())
wanted = {
    "ARENA_PROGRAM_ID": idl["address"],
    "OPERATOR_KEYPAIR": keypair("operator"),
    "AGENT_KEYPAIR": keypair("agent"),
}

os.close(os.open(env, os.O_WRONLY | os.O_CREAT, 0o600))
lines = env.read_text().splitlines(keepends=True)
missing = dict(wanted)
changed = False
for i, line in enumerate(lines):
    key, sep, value = line.partition("=")
    key = key.strip()
    if sep and key in missing:
        new = missing.pop(key)
        current = value.strip().strip("'\"")
        if not current:
            lines[i] = f"{key}={new}\n"
            changed = True
            print(f"{key}: filled empty value")
        else:
            print(f"{key}: kept existing value" + ("" if current == new else " (differs from chain/keys)"))

if changed:
    env.write_text("".join(lines))
if missing:
    # Appending leaves every other line exactly as it was.
    with env.open("a") as out:
        if lines and not lines[-1].endswith("\n"):
            out.write("\n")
        out.writelines(f"{key}={value}\n" for key, value in missing.items())
    print("added: " + ", ".join(missing))
