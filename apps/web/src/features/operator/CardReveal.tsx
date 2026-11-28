import type { Card } from "@/contracts/api";
import styles from "./reveal.module.css";

/** The fighter card assembling: a scanning placeholder, then each part landing in turn. */
export function CardReveal({ card }: { card: Card | null }) {
  if (!card) {
    return (
      <div className={`${styles.card} ${styles.scanning}`} role="status">
        <span>Reading the page…</span>
      </div>
    );
  }
  return (
    <article className={styles.card} key={card.id + card.name}>
      <div className={`${styles.art} ${styles.part}`}>
        {card.imageUrl ? (
          // Remote screenshot from any host.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.imageUrl} alt={card.description} referrerPolicy="no-referrer" />
        ) : (
          <b>{card.name.slice(0, 1).toUpperCase()}</b>
        )}
      </div>
      <h3 className={styles.part}>{card.name}</h3>
      <p className={styles.part}>{card.oneLiner}</p>
      <ul>
        {card.claims.map((claim) => (
          <li key={claim} className={styles.part}>
            {claim}
          </li>
        ))}
      </ul>
      <small className={styles.part}>{card.description}</small>
    </article>
  );
}
