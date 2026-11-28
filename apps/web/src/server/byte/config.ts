function amount(name: string, fallback: string): bigint {
  const raw = process.env[name];
  return BigInt(raw && /^\d+$/.test(raw) ? raw : fallback);
}

function integer(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

/** Amounts are USDC base units (6 decimals). */
export function byteConfig() {
  const reward = amount("BYTE_BOUNTY_REWARD", "100000");
  const maxClaims = integer("BYTE_BOUNTY_CLAIMS", 5) || 5;
  return {
    duels: 6,
    votesNeeded: 3,
    winScore: 4,
    maxChecks: integer("BYTE_MAX_CHECKS", 8) || 8,
    /** One check_humans call waits this long for votes. Must stay well under 12 s. */
    checkWaitMs: Math.min(integer("BYTE_CHECK_WAIT_MS", 7000), 8000),
    reward,
    maxClaims,
    bountyCost: reward * BigInt(maxClaims),
    runBudget: amount("BYTE_RUN_BUDGET", "1500000"),
    /** Ceiling on agent spending across all runs in 24 hours. */
    dailyBudget: amount("BYTE_DAILY_BUDGET", "5000000"),
    bountySeconds: integer("BYTE_BOUNTY_SECONDS", 24 * 3600) || 24 * 3600,
    /** ask_humans answers after this even if the chain call is still running. */
    chainWaitMs: 8000,
  };
}

export function usdc(base: bigint | string): string {
  const v = BigInt(base);
  const unit = BigInt(1_000_000);
  const fraction = (v % unit).toString().padStart(6, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${v / unit}.${fraction}`;
}
