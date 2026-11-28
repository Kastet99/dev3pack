import { Anton } from "next/font/google";
import Link from "next/link";
import styles from "./home.module.css";

const display = Anton({ subsets: ["latin"], weight: "400", variable: "--font-display" });

const venues = [
  {
    name: "Design Studio",
    activity: "Design duels",
    description: "Compare two products and vote for the stronger design.",
    icon: "◇",
    color: styles.coral,
  },
  {
    name: "Byte Studio",
    activity: "Human judgment",
    description: "Weigh in on Byte’s picks and see where human taste diverges.",
    icon: "✳",
    color: styles.mint,
  },
  {
    name: "VC Arena",
    activity: "Pitch battles",
    description: "Read two founders’ pitches. Decide which one you’d back.",
    icon: "△",
    color: styles.gold,
  },
];

export default function Home() {
  return (
    <main className={`${styles.home} ${display.variable}`}>
      <div className={styles.hero}>
        <header className={styles.nav}>
          <Link href="/" className={styles.brand} aria-label="Founder Arena home">
            FOUNDER <span>ARENA</span>
          </Link>
          <nav aria-label="Main navigation" className={styles.navLinks}>
            <a className={styles.districtLink} href="#district">The district</a>
            <Link className={styles.operator} href="/operator">Operator console <span aria-hidden="true">↗</span></Link>
          </nav>
        </header>
        <section className={styles.lead} aria-labelledby="title">
          <p className={styles.eyebrow}><i /> Waterfront District</p>
          <h1 id="title">FOUNDER<br /><em>ARENA</em></h1>
          <p className={styles.description}>Three venues. Head-to-head product duels. Human judgment meets AI on the waterfront.</p>
          <div className={styles.actions}>
            <a className={styles.primary} href="https://github.com/Kastet99/dev3pack/releases/latest">
              Get the Android app <span aria-hidden="true">↗</span>
            </a>
            <a className={styles.secondary} href="#district">Explore the venues <span aria-hidden="true">↓</span></a>
          </div>
        </section>
      </div>
      <section className={styles.district} id="district" aria-labelledby="venues">
        <div className={styles.districtHeading}>
          <h2 id="venues">Choose your venue</h2>
          <p>Android game · Solana devnet</p>
        </div>
        <div className={styles.venues}>
          {venues.map((venue) => (
            <article key={venue.name} className={`${styles.venue} ${venue.color}`}>
              <span className={styles.venueIcon} aria-hidden="true">{venue.icon}</span>
              <div>
                <p className={styles.activity}>{venue.activity}</p>
                <h3>{venue.name}</h3>
                <p className={styles.venueCopy}>{venue.description}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
      <footer className={styles.footer}><span>Founder Arena</span><span>Devnet USDC has no cash value</span></footer>
    </main>
  );
}
