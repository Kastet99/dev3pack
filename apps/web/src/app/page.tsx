import Link from "next/link";

export default function Home() {
  return (
    <main className="arena-home">
      <div className="arena-sun" aria-hidden="true" />
      <div className="arena-skyline" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
      <header className="arena-nav">
        <Link href="/" className="arena-brand">FOUNDER<span>ARENA</span></Link>
        <div className="arena-nav-right"><span className="arena-live"><b /> DEVNET IS LIVE</span><Link href="/operator">OPERATOR CONSOLE ↗</Link></div>
      </header>
      <div className="arena-content">
        <div className="arena-eyebrow">✦ &nbsp; WELCOME TO THE NEIGHBORHOOD &nbsp; ✦</div>
        <h1>YOUR IDEA.<br /><em>THE STREETS</em><br />WILL DECIDE.</h1>
        <p className="arena-lead">A day in the life of a founder: put your project out there, let the people judge, and see what hits.</p>
        <div className="arena-actions"><Link className="arena-button" href="/operator">ENTER THE ARENA <span>↗</span></Link><span className="arena-side-note">REAL PEOPLE.<br />REAL OPINIONS.</span></div>
      </div>
      <div className="arena-bottom">
        <div><span className="arena-number">01</span><p><strong>BRING YOUR IDEA</strong><br />Turn your project into a fighter card.</p></div>
        <div><span className="arena-number">02</span><p><strong>LET ’EM VOTE</strong><br />Real people choose what they like.</p></div>
        <div><span className="arena-number">03</span><p><strong>GET THE TAKE</strong><br />Human taste meets AI judgment.</p></div>
      </div>
      <footer className="arena-footer"><span>FOUNDER ARENA © 2026</span><span>SOLANA DEVNET · NO REAL MONEY</span><span>MADE FOR THE HUSTLE ★</span></footer>
    </main>
  );
}
