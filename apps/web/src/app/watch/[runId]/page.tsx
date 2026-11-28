import type { Metadata } from "next";
import { Anton, Barlow_Semi_Condensed } from "next/font/google";
import { Suspense } from "react";
import { WatchScreen } from "@/features/watch/WatchScreen";

const display = Anton({ subsets: ["latin"], weight: "400", variable: "--font-display" });
const body = Barlow_Semi_Condensed({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Founder Arena: live run",
  robots: { index: false },
};

/** Spectator page for one Byte run. No login, no audio, no controls. */
export default function Page({ params }: PageProps<"/watch/[runId]">) {
  return (
    <div className={`${display.variable} ${body.variable}`}>
      <Suspense fallback={<div style={{ position: "fixed", inset: 0, background: "#11121f" }} />}>
        {params.then(({ runId }) => (
          <WatchScreen runId={runId} />
        ))}
      </Suspense>
    </div>
  );
}
