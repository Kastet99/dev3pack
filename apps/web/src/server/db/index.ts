// One data interface, two backends. Server only.
import { createMemoryDb } from "./memory";
import { createSupabaseDb } from "./supabase";
import type { Db } from "./types";

export * from "./types";

const holder = globalThis as unknown as { __arenaDb?: Db };

export function db(): Db {
  if (holder.__arenaDb) return holder.__arenaDb;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) {
    holder.__arenaDb = createSupabaseDb(url, key);
  } else {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_MEMORY_STORE !== "1") {
      throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
    }
    holder.__arenaDb = createMemoryDb();
  }
  return holder.__arenaDb;
}
