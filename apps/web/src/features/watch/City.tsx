import type { ReactNode } from "react";
import type { BuildingId } from "@/contracts/api";
import styles from "./watch.module.css";

const INK = "#25221d";
const GLASS = "#5f7d78";

/** Original storefronts, drawn in a 200 x 140 box standing on the bottom edge. */
const FACADES: Record<BuildingId, ReactNode> = {
  design_studio: (
    <>
      <path d="M14 140 V44 H40 V30 H160 V44 H186 V140 Z" fill="#cf8f66" />
      <rect x="28" y="84" width="60" height="42" fill={GLASS} />
      <rect x="112" y="78" width="46" height="62" fill="#6b4632" />
      <path d="M20 68 H96 L90 86 H26 Z" fill="#f1e2bd" />
      <path d="M32 68 h12 l-1 18 h-11 Z M56 68 h12 v18 h-12 Z M80 68 h12 l-5 18 h-8 Z" fill="#b6513a" />
    </>
  ),
  byte_studio: (
    <>
      <path d="M18 140 V34 H182 V140 Z" fill="#6f8f86" />
      <path d="M120 34 V10 M120 10 l-16 10 M120 14 l18 8" fill="none" />
      <ellipse cx="52" cy="22" rx="22" ry="11" fill="#e9dcb8" transform="rotate(-24 52 22)" />
      <path d="M30 70 h36 v26 h-36 Z M82 70 h36 v26 h-36 Z M134 70 h36 v26 h-36 Z" fill="#2f4a4b" />
      <rect x="78" y="106" width="44" height="34" fill="#33261d" />
    </>
  ),
  vc_arena: (
    <>
      <path d="M10 140 V56 L100 14 L190 56 V140 Z" fill="#e5d3a6" />
      <path d="M20 62 H180 V74 H20 Z" fill="#c9a15c" />
      <path d="M32 74 h16 v66 h-16 Z M68 74 h16 v66 h-16 Z M116 74 h16 v66 h-16 Z M152 74 h16 v66 h-16 Z" fill="#f6ead0" />
      <rect x="90" y="96" width="20" height="44" fill="#6b4632" />
    </>
  ),
  product_lab: (
    <>
      <path d="M26 140 V52 H174 V140 Z" fill="#8c8574" />
      <path d="M44 76 h44 v34 h-44 Z M112 76 h44 v34 h-44 Z" fill="#4c493f" />
      <path d="M44 76 l44 34 M88 76 l-44 34 M112 76 l44 34 M156 76 l-44 34" stroke="#b08d5e" strokeWidth="6" fill="none" />
    </>
  ),
  office: (
    <>
      <path d="M36 140 V62 H164 V140 Z" fill="#7d7869" />
      <path d="M52 82 h28 v22 h-28 Z M120 82 h28 v22 h-28 Z" fill="#47453c" />
      <path d="M86 98 h28 v42 h-28 Z" fill="#524536" />
      <path d="M86 108 h28 M86 120 h28 M86 132 h28" stroke="#a99d82" fill="none" />
    </>
  ),
};

const BUILDINGS: { id: BuildingId; name: string; locked?: boolean }[] = [
  { id: "design_studio", name: "Design Studio" },
  { id: "byte_studio", name: "Byte Studio" },
  { id: "vc_arena", name: "VC Arena" },
  { id: "product_lab", name: "Product Lab", locked: true },
  { id: "office", name: "Office", locked: true },
];

/** The block Byte walks. Its avatar strolls to whichever building it is in. */
export function City({ location }: { location: BuildingId }) {
  const index = Math.max(
    0,
    BUILDINGS.findIndex((b) => b.id === location),
  );
  const slot = 100 / BUILDINGS.length;
  return (
    <section className={styles.city} aria-label={`Byte is at ${BUILDINGS[index].name}`}>
      <div className={styles.buildings}>
        {BUILDINGS.map((b) => (
          <div
            key={b.id}
            className={`${styles.building} ${b.id === location ? styles.buildingActive : ""} ${
              b.locked ? styles.buildingLocked : ""
            }`}
          >
            <svg viewBox="0 0 200 140" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
              <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
                {FACADES[b.id]}
              </g>
            </svg>
            <span className={styles.sign}>{b.locked ? `${b.name} · closed` : b.name}</span>
          </div>
        ))}
      </div>
      <div className={styles.street} />
      <div className={styles.walker} style={{ left: `${slot * index + slot * 0.8}%` }}>
        {/* key restarts the walk animation on every move */}
        <div key={location} className={styles.bot}>
          <svg viewBox="0 0 60 84" aria-hidden="true">
            <g stroke={INK} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
              <path d="M30 14 V6" fill="none" />
              <circle cx="30" cy="5" r="3.5" fill="#d9613f" />
              <rect x="9" y="14" width="42" height="28" rx="7" fill="#f1e4c3" />
              <path d="M14 22 H46 L43 32 H34 L30 26 L26 32 H17 Z" fill={INK} />
              <rect x="15" y="44" width="30" height="24" rx="4" fill="#d9613f" />
              <path d="M30 46 V66" fill="none" />
              <path className={styles.legLeft} d="M22 68 L19 80 H12" fill="none" strokeWidth="5" />
              <path className={styles.legRight} d="M38 68 L41 80 H48" fill="none" strokeWidth="5" />
              <path d="M15 48 L6 60 M45 48 L54 60" fill="none" strokeWidth="4.5" />
            </g>
          </svg>
          <span className={styles.name}>BYTE</span>
        </div>
      </div>
    </section>
  );
}
