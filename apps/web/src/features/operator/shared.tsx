"use client";

// The operator token stays in this tab's sessionStorage and is sent only to our own API.
import { useCallback, useState, useSyncExternalStore } from "react";

const KEY = "arena-operator-token";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setStored(token: string) {
  if (token) sessionStorage.setItem(KEY, token);
  else sessionStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

export function useOperator() {
  const token = useSyncExternalStore(
    subscribe,
    () => sessionStorage.getItem(KEY) ?? "",
    () => "",
  );
  const api = useCallback(
    async <T,>(path: string, body?: unknown): Promise<T> => {
      const res = await fetch(path, {
        method: body === undefined ? "GET" : "POST",
        headers: { "x-operator-token": token, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `request failed (${res.status})`);
      return data as T;
    },
    [token],
  );
  return { token, signIn: setStored, signOut: () => setStored(""), api };
}

export function SignIn({ onToken }: { onToken: (token: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      className={`${panel} mx-auto mt-16 max-w-md`}
      onSubmit={(e) => {
        e.preventDefault();
        onToken(value.trim());
      }}
    >
      <label className={label} htmlFor="operator-token">
        Operator token
      </label>
      <input
        id="operator-token"
        type="password"
        autoComplete="off"
        className={input}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button className={button} disabled={!value.trim()}>
        Open console
      </button>
    </form>
  );
}

export const usdc = (base: string | null) => (base === null ? "—" : (Number(base) / 1_000_000).toFixed(2));

export const explorer = (kind: "tx" | "address", value: string) =>
  `https://explorer.solana.com/${kind}/${encodeURIComponent(value)}?cluster=devnet`;

export const page = "min-h-dvh bg-[#393a2c] px-4 py-6 text-[#f8f2df] sm:px-8";
export const panel = "flex flex-col gap-3 rounded-sm border-2 border-[#1f211b] bg-[#555445] p-5 shadow-[4px_4px_0_#24251d]";
export const label = "text-xs uppercase tracking-widest text-[#ded2ad]";
export const input =
  "w-full rounded-sm border-2 border-[#292b22] bg-[#34362b] px-3 py-2 text-sm outline-none focus:border-[#e2b765]";
export const button =
  "self-start rounded-sm border-2 border-[#24251d] bg-[#e2b765] px-4 py-2 text-sm font-bold text-[#24251d] shadow-[3px_3px_0_#24251d] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40";
export const link = "text-[#f4ce82] underline";
