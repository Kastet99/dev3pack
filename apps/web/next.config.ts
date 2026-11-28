import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

// Lets phones and laptops on the same network load the dev server.
const lanHosts = Object.values(networkInterfaces())
  .flat()
  .flatMap((n) => (n && n.family === "IPv4" && !n.internal ? [n.address] : []));

// Public player API: no cookies, so a wildcard origin is safe. Operator routes get no CORS.
const cors = [
  { key: "Access-Control-Allow-Origin", value: "*" },
  { key: "Access-Control-Allow-Methods", value: "GET, POST, OPTIONS" },
  { key: "Access-Control-Allow-Headers", value: "Content-Type, Authorization" },
  { key: "Access-Control-Max-Age", value: "86400" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  devIndicators: false,
  allowedDevOrigins: lanHosts,
  // Bundling its ESM build fails at runtime ("exports is not defined"); let Node require it.
  serverExternalPackages: ["@anchor-lang/core"],
  turbopack: {
    rules: {
      // Tailwind only processes the global stylesheet; CSS Modules must keep their scoping.
      "globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      ...["health", "transcribe", "quests/next", "quests/:id/result", "votes", "claims/:path*", "bounties", "byte/:path*", "slides/duel", "slides/vote", "slides/ranking", "colosseum/pitches"].map(
        (path) => ({ source: `/api/${path}`, headers: cors }),
      ),
      // Byte Arena embeds the spectator page. Never add X-Frame-Options here.
      {
        source: "/watch/:path*",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors https://app.bytearena.fun" }],
      },
      // Pages that hold the operator token must not be framed.
      ...["/operator", "/results/:path*"].map((source) => ({
        source,
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      })),
    ];
  },
};

export default nextConfig;
