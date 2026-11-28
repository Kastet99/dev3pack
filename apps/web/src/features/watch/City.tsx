import type { BuildingId } from "@/contracts/api";
import styles from "./watch.module.css";

const BUILDINGS: { id: BuildingId; name: string; color: string; height: number; locked?: boolean }[] = [
  { id: "design_studio", name: "Design Studio", color: "#ff3df2", height: 78 },
  { id: "byte_studio", name: "Byte Studio", color: "#27f5ff", height: 96 },
  { id: "vc_arena", name: "VC Arena", color: "#ffd23d", height: 86 },
  { id: "product_lab", name: "Product Lab", color: "#6b6496", height: 62, locked: true },
  { id: "office", name: "Office", color: "#6b6496", height: 54, locked: true },
];

/** The street Byte walks. Its avatar slides to whichever building it is in. */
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
            style={{ "--neon": b.color, "--height": `${b.height}%` } as React.CSSProperties}
          >
            <div className={styles.tower}>
              <span className={styles.sign}>
                {b.locked ? "🔒 " : ""}
                {b.name}
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className={styles.street} />
      <div className={styles.walker} style={{ left: `${slot * index + slot / 2}%` }}>
        {/* key restarts the walk animation on every move */}
        <div key={location} className={styles.bot}>
          <span className={styles.antenna} />
          <span className={styles.head}>
            <i />
            <i />
          </span>
          <span className={styles.name}>BYTE</span>
        </div>
      </div>
    </section>
  );
}
