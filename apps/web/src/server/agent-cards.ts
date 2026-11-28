// Cards written by a paying agent carry this marker in their source URL.
import type { Card } from "@/contracts/api";

export const agentSource = (url: string, orderId: string, side: "a" | "b") =>
  `${url.split("#")[0]}#judgment-${orderId}-${side}`;

export const isAgentCard = (card: Card | undefined) => card?.sourceUrl.includes("#judgment-") ?? false;
