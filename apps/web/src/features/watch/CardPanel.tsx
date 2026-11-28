import type { Card, Side } from "@/contracts/api";
import styles from "./watch.module.css";

function hue(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export interface CardResult {
  votes: number;
  total: number;
  winner: boolean;
  byte: boolean;
}

export function CardPanel({ side, card, result }: { side: Side; card: Card; result: CardResult | null }) {
  const percent = result && result.total ? Math.round((result.votes / result.total) * 100) : 0;
  const h = hue(card.id + card.name);
  return (
    <article
      className={`${styles.card} ${side === "a" ? styles.cardA : styles.cardB} ${result?.winner ? styles.cardWinner : ""}`}
    >
      <div className={styles.art}>
        <div
          className={styles.artFallback}
          style={{ filter: `hue-rotate(${(h % 50) - 25}deg)` }}
        >
          <span>{card.name.slice(0, 1).toUpperCase()}</span>
        </div>
        {card.imageUrl && (
          // Remote project images from any host; next/image would need every domain listed.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={card.imageUrl}
            alt=""
            referrerPolicy="no-referrer"
            onError={(e) => (e.currentTarget.style.display = "none")}
          />
        )}
        <b className={styles.sideTag}>{side.toUpperCase()}</b>
        {result?.byte && <b className={styles.byteTag}>BYTE LEANED HERE</b>}
        {result?.winner && <b className={styles.pickTag}>CROWD PICK</b>}
      </div>
      <div className={styles.cardBody}>
        <h2>{card.name}</h2>
        <p className={styles.oneLiner}>{card.oneLiner}</p>
        <ul>
          {card.claims.map((claim) => (
            <li key={claim}>{claim}</li>
          ))}
        </ul>
        <p className={styles.description}>{card.description}</p>
      </div>
      {result && (
        <div className={styles.votes}>
          <i style={{ width: `${percent}%` }} />
          <span>
            {percent}% · {result.votes} human {result.votes === 1 ? "vote" : "votes"}
          </span>
        </div>
      )}
    </article>
  );
}
