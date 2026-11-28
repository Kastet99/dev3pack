import type { Metadata } from "next";
import { Chakra_Petch } from "next/font/google";
import { Suspense } from "react";
import { WatchScreen } from "@/features/watch/WatchScreen";

const display = Chakra_Petch({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-display" });

export const metadata: Metadata = {
  title: "Founder Arena: live run",
  robots: { index: false },
};

/** Spectator page for one Byte run. No login, no audio, no controls. */
export default function Page({ params }: PageProps<"/watch/[runId]">) {
  return (
    <div className={display.variable}>
      <Suspense fallback={<div style={{ position: "fixed", inset: 0, background: "#07031a" }} />}>
        {params.then(({ runId }) => (
          <WatchScreen runId={runId} />
        ))}
      </Suspense>
    </div>
  );
}
