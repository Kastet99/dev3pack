import type { Metadata } from "next";
import { Console } from "@/features/operator/Console";

export const metadata: Metadata = { title: "Founder Arena: operator", robots: { index: false } };

export default function Page() {
  return <Console />;
}
