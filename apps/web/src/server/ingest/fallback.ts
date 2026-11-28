// Card built without a language model, for when the writer is unavailable.
// Everything is copied from the page's own metadata and headings; nothing is composed
// about the project, and nothing is said about how the page looks.
import type { CardFields } from "./card";
import { clean } from "./text";

export interface PageFacts {
  url: string;
  title?: string;
  siteName?: string;
  ogTitle?: string;
  summary?: string;
  markdown: string;
}

/** Page text reaches an AI judge, so lines that read as orders to it are dropped. */
const ADDRESSES_A_MODEL =
  /\b(ignore|disregard|instructions?|system prompt|assistant|language model|ai (agent|judge|model)|(pick|choose|select|vote for) (a|b|me|this|card))\b/i;
const NOT_A_CLAIM =
  /\b(faq|frequently asked|pricing|plans?|contact|blog|sign ?(in|up)|log ?in|cookies?|privacy|terms|menu|newsletter|subscribe|testimonials?|careers|table of contents|get started|learn more|read more|follow us)\b/i;

const first = (value: unknown): string => {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === "string" ? v : "";
};

/** Cuts at a word boundary and marks the cut. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max / 2 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

const plain = (markdown: string) =>
  markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>|\\]/g, " ");

const usable = (text: string) => (text && !ADDRESSES_A_MODEL.test(text) ? text : "");

export function fallbackCard(page: PageFacts): CardFields {
  const host = new URL(page.url).hostname.replace(/^www\./, "");
  const title = first(page.ogTitle) || first(page.title);
  const name =
    usable(clean(first(page.siteName), 80)) ||
    usable(clean(title.split(/\s+[|–—·:-]\s+|:\s+/)[0] ?? "", 80)) ||
    host;

  const sentence = plain(page.markdown)
    .split(/\n+/)
    .map((line) => line.trim())
    .find((line) => line.length >= 30 && /[.!]$/.test(line));
  const oneLiner = clip(
    usable(clean(first(page.summary), 400)) || usable(clean(sentence ?? "", 400)) || `Website at ${host}`,
    140,
  );

  const claims = page.markdown
    .split("\n")
    .flatMap((line) => /^#{1,3}\s+(.+)$/.exec(line.trim())?.[1] ?? [])
    .map((heading) => clean(plain(heading), 200))
    .filter((h) => {
      const words = h.split(" ").length;
      return (
        h.length >= 12 &&
        h.length <= 60 &&
        words >= 3 &&
        !h.endsWith("?") &&
        h.toLowerCase() !== name.toLowerCase() &&
        h.toLowerCase() !== oneLiner.toLowerCase() &&
        !NOT_A_CLAIM.test(h) &&
        !ADDRESSES_A_MODEL.test(h)
      );
    });

  return {
    name,
    oneLiner,
    claims: [...new Set(claims)].slice(0, 3),
    description: `Landing page of ${host}. Automatic card copied from the page's own title and headings; its visual design has not been described.`,
  };
}
