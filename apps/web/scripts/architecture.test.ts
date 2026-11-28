import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createMemoryDb } from "../src/server/db/memory";
import { UniqueViolation } from "../src/server/db/types";

async function main() {
  for (const name of ["api.ts", "fixtures.ts"]) {
    assert.equal(readFileSync(resolve(`src/contracts/${name}`), "utf8"), readFileSync(resolve(`../mobile/src/contracts/${name}`), "utf8"), `${name} contracts differ`);
  }
  const dir = mkdtempSync(join(tmpdir(), "arena-db-"));
  process.env.DATA_FILE = join(dir, "store.json");
  writeFileSync(process.env.DATA_FILE, "{}");
  try {
    const db = createMemoryDb();
    const row = (id: string, version: number) => ({ id, callsign: id, api_key_hash: id, state: {}, version, finished: false, created_at: "2026-01-01", updated_at: "2026-01-01" });
    await db.insert("byte_runs", row("a", 10));
    await db.insert("byte_runs", row("b", 2));
    assert.deepEqual((await db.find("byte_runs", { order: { column: "version", ascending: true } })).map((r) => r.version), [2, 10]);
    await assert.rejects(db.update("byte_runs", { id: "a" }, { id: "b" }), UniqueViolation);
    assert.equal((await db.find("byte_runs", { eq: { id: "a" } })).length, 1);
    console.log("Architecture checks passed");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
void main();
