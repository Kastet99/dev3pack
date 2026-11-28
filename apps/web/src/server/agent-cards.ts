// Cards written by a paying agent carry this marker in their source URL.
import type { Card } from "@/contracts/api";

/** `key` is shown to players, so it must never be an order id (that one unlocks the results). */
export const agentSource = (url: string, key: string, side: "a" | "b") =>
  `${url.split("#")[0]}#judgment-${key}-${side}`;

export const isAgentCard = (card: Card | undefined) => card?.sourceUrl.includes("#judgment-") ?? false;
