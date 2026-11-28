import { createClient } from "@supabase/supabase-js";
import { type Db, type Query, type TableName, type Tables, UniqueViolation } from "./types";

const PAGE = 1000;

export function createSupabaseDb(url: string, serviceKey: string): Db {
  const client = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      // Each call must finish well inside Byte's 12 s limit.
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(8000) }),
    },
  });

  const fail = (table: string, error: { code?: string; message: string }): never => {
    if (error.code === "23505") throw new UniqueViolation(table);
    throw new Error(`supabase ${table}: ${error.message}`);
  };

  return {
    kind: "supabase",
    async insert<T extends TableName>(table: T, row: Tables[T]) {
      const { data, error } = await client.from(table).insert(row as never).select().single();
      if (error) fail(table, error);
      return data as unknown as Tables[T];
    },
    async find<T extends TableName>(table: T, query: Query<Tables[T]> = {}) {
      if (query.in && query.in.values.length === 0) return [];
      const out: Tables[T][] = [];
      const want = query.limit ?? Number.POSITIVE_INFINITY;
      for (let from = 0; out.length < want; from += PAGE) {
        let q = client.from(table).select("*");
        for (const [k, v] of Object.entries(query.eq ?? {})) {
          q = v === null ? q.is(k, null) : q.eq(k, v as never);
        }
        if (query.in) q = q.in(query.in.column, query.in.values as never);
        // A stable order is required for paging.
        if (query.order) q = q.order(query.order.column, { ascending: query.order.ascending });
        q = q.order(table === "campaigns" ? "address" : "id");
        const size = Math.min(PAGE, want - out.length);
        const { data, error } = await q.range(from, from + size - 1);
        if (error) fail(table, error);
        out.push(...((data ?? []) as unknown as Tables[T][]));
        if (!data || data.length < size) break;
      }
      return out;
    },
    async update<T extends TableName>(table: T, where: Partial<Tables[T]>, patch: Partial<Tables[T]>) {
      let q = client.from(table).update(patch as never);
      for (const [k, v] of Object.entries(where)) {
        q = v === null ? q.is(k, null) : q.eq(k, v as never);
      }
      const { data, error } = await q.select();
      if (error) fail(table, error);
      return (data ?? []) as unknown as Tables[T][];
    },
    async reserveSpend({ id, runId, amount, cap, since }) {
      const { data, error } = await client.rpc("reserve_bounty_spend", {
        p_id: id,
        p_run: runId,
        p_amount: amount.toString(),
        p_cap: cap.toString(),
        p_since: since.toISOString(),
      });
      if (error) fail("bounty_spend", error);
      return data === true;
    },
  };
}
