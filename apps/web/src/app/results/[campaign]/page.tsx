import type { Metadata } from "next";
import { Suspense } from "react";
import { Results } from "@/features/operator/Results";

export const metadata: Metadata = { title: "Founder Arena: results", robots: { index: false } };

export default function Page({ params }: PageProps<"/results/[campaign]">) {
  return (
    <Suspense fallback={<main className="min-h-dvh bg-[#393a2c]" />}>
      {params.then(({ campaign }) => (
        <Results campaign={campaign} />
      ))}
    </Suspense>
  );
}
