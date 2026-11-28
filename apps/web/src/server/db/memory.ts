// Local fallback store for development without Supabase keys.
// Single process only. Persists to .data/store.json so restarts keep votes.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { devSeed } from "../fixtures/dev-seed";
import { type Db, type Query, type TableName, type Tables, UNIQUE_KEYS, UniqueViolation } from "./types";

export type Dump = { [T in TableName]: Tables[T][] };

export function emptyDump(): Dump {
  return {
    slide_entries: [],
    slide_votes: [],
    projects: [],
    campaigns: [],
    quests: [],
    votes: [],
    claims: [],
    byte_runs: [],
    byte_leans: [],
    events: [],
    bounty_spend: [],
  };
}

function matches<T>(row: T, where: Partial<T>): boolean {
  return (Object.keys(where) as (keyof T)[]).every((k) => row[k] === where[k]);
}

export function createMemoryDb(): Db {
  const file = resolve(/* turbopackIgnore: true */ process.cwd(), process.env.DATA_FILE ?? ".data/store.json");
  let data: Dump;
  try {
    data = { ...emptyDump(), ...(JSON.parse(readFileSync(file, "utf8")) as Partial<Dump>) };
  } catch {
    data = process.env.NODE_ENV === "production" ? emptyDump() : devSeed();
  }

  const persist = () => {
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify(data));
      renameSync(`${file}.tmp`, file);
    } catch {
      // Read-only filesystem: stay in memory.
    }
  };
  persist();

  const rows = <T extends TableName>(table: T) => data[table] as Tables[T][];
  const copy = <T>(value: T): T => structuredClone(value);

  return {
    kind: "memory",
    async insert(table, row) {
      for (const key of UNIQUE_KEYS[table]) {
        if (rows(table).some((existing) => key.every((k) => existing[k] === row[k]))) {
          throw new UniqueViolation(table);
        }
      }
      rows(table).push(copy(row));
      persist();
      return copy(row);
    },
    async find<T extends TableName>(table: T, query: Query<Tables[T]> = {}) {
      let out = rows(table).filter((r) => (query.eq ? matches(r, query.eq) : true));
      if (query.in) {
        const { column, values } = query.in;
        const set = new Set(values);
        out = out.filter((r) => set.has(String(r[column])));
      }
      if (query.order) {
        const { column, ascending } = query.order;
        out = [...out].sort((x, y) => {
          const a = x[column];
          const b = y[column];
          if (a == null || b == null) return a == null && b == null ? 0 : (a == null ? 1 : -1) * (ascending ? 1 : -1);
          const comparison = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
          return comparison * (ascending ? 1 : -1);
        });
      }
      if (query.limit !== undefined) out = out.slice(0, query.limit);
      return copy(out);
    },
    async update(table, where, patch) {
      const current = rows(table);
      const hit = current.filter((r) => matches(r, where));
      const updated = current.map((row) => matches(row, where) ? { ...row, ...copy(patch) } : row);
      for (const key of UNIQUE_KEYS[table]) {
        for (let i = 0; i < updated.length; i++) {
          if (updated.slice(i + 1).some((other) => key.every((k) => updated[i][k] === other[k]))) {
            throw new UniqueViolation(table);
          }
        }
      }
      for (const row of hit) Object.assign(row as object, copy(patch));
      if (hit.length) persist();
      return copy(hit);
    },
    async reserveSpend({ id, runId, amount, cap, since }) {
      const spent = data.bounty_spend
        .filter((s) => !s.released && Date.parse(s.created_at) >= since.getTime())
        .reduce((sum, s) => sum + BigInt(s.amount), BigInt(0));
      if (spent + amount > cap) return false;
      data.bounty_spend.push({
        id,
        run_id: runId,
        amount: amount.toString(),
        released: false,
        created_at: new Date().toISOString(),
      });
      persist();
      return true;
    },
  };
}
