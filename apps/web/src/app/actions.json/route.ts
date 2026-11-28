// Tells action clients which website paths have an action behind them.
import { actionJson, preflight } from "@/server/actions";

export const OPTIONS = preflight;

export function GET() {
  return actionJson({
    rules: [
      { pathPattern: "/duel/*", apiPath: "/api/actions/duel/*" },
      { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
    ],
  });
}
