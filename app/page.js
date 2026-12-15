import Link from "next/link";
import Logo from "../components/Logo";

const Check = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#121212" strokeWidth="3.5" strokeLinecap="square" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg>
);

function Composition() {
  return (
    <svg viewBox="0 0 480 480" className="comp" role="img" aria-label="Abstract composition of a circle, a rotated square and a triangle">
      <defs>
        <pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2" fill="#fff" opacity=".35" /></pattern>
      </defs>
      <rect width="480" height="480" fill="url(#dots)" />
      <circle cx="160" cy="170" r="110" fill="#F0C020" stroke="#121212" strokeWidth="6" />
      <rect x="230" y="130" width="190" height="190" fill="#D02020" stroke="#121212" strokeWidth="6" transform="rotate(45 325 225)" />
      <rect x="110" y="270" width="200" height="170" fill="#fff" stroke="#121212" strokeWidth="6" />
      <polygon points="210,300 270,410 150,410" fill="#121212" />
      <line x1="40" y1="450" x2="440" y2="60" stroke="#121212" strokeWidth="6" />
    </svg>
  );
}

const costs = [
  { t: "Entry slippage", d: "The price you push against while buying into a thin book.", s: "circle" },
  { t: "Exit slippage", d: "Usually larger, because you sell a bigger position into the same book.", s: "square" },
  { t: "Spread", d: "Crossed once to get in and once to get out.", s: "rot" },
  { t: "Fees", d: "Charged on both sides, on top of everything above.", s: "tri" },
];
const problems = [
  { t: "The book is thinner than the chart", d: "A token can show a healthy market cap and still have a few tens of thousands of dollars within 2% of the price. Size up and you pay for every dollar past that point.", c: "red", s: "circle" },
  { t: "Backtests trade for free", d: "Paper returns assume mid prices, any size, no friction. The number looks clean because nothing was subtracted from it.", c: "blue", s: "square" },
  { t: "The exit is the harder trade", d: "If the basket worked, you are selling more value than you bought. Sizing by what the market can absorb beats picking one more winner.", c: "yellow", s: "tri" },
];
const feats = [
  ["Builds from your rules", "Theme, market cap band, volume floor, ranking and weighting."],
  ["Reads real depth", "CoinGecko exchange order book depth, or Solana DEX pool reserves from the CoinGecko onchain API, sets slippage at your size."],
  ["Shows both outcomes", "Paper return and realizable return, with the gap filled in."],
  ["Points at what fills", "Every token gets an executability score and a size it can take."],
  ["Exports the result", "Copy the list or JSON, or download a CSV."],
];
const steps = [
  ["Set the rules", "Choose a theme, a size band and how to rank candidates."],
  ["Pick a size", "Enter the capital you would actually deploy."],
  ["Read the gap", "Compare paper return with what you could keep."],
  ["Take the list", "Copy or download the basket with weights and costs."],
];
const faqs = [
  ["Is this a price quote?", "No. It is an estimate built from a current CoinGecko depth snapshot. Use it to compare baskets and sizes, not to promise fills."],
  ["Where does the data come from?", "Market cap, volume and price history come from the CoinGecko API, and Solana pool data comes from the CoinGecko onchain API. Slippage comes from per-venue order book depth, summed across live venues with a 20 percent routing haircut."],
  ["What happens to tokens with no depth data?", "They are skipped and listed. Nothing is filled in with guesses."],
  ["Does it cover Solana?", "Yes. Switch the liquidity source to Solana DEX pools and the basket is built from onchain Solana pools. Slippage is modeled from pool reserves, and every token links to its pool and exports with its mint address."],
];

const Shape = ({ k, c }) => <i className={`shape ${k} ${c || ""}`} aria-hidden="true" />;

export default function Home() {
  return (
    <div className="land">
      <nav className="band nav">
        <div className="wrap navin">
          <span className="brand"><Logo />Basket Builder</span>
          <div className="links"><a href="#problem">Problem</a><a href="#how">How it works</a><a href="#faq">FAQ</a></div>
          <Link href="/dashboard" className="btn red sm">Open dashboard</Link>
        </div>
      </nav>

      <header className="band hero">
        <div className="herotext">
          <p className="label">CoinGecko Long Tail Hackathon / Trading</p>
          <h1>A basket is only as good as its exit.</h1>
          <p className="lede">Long-tail indices look great in a backtest because the backtest trades at the mid price, in any size, for free. Real order books do not. Build a basket, then see the return you could actually keep.</p>
          <div className="ctas">
            <Link href="/dashboard" className="btn red">Build a basket</Link>
            <a href="#problem" className="btn outline">See the problem</a>
          </div>
        </div>
        <div className="heropanel"><Composition /></div>
      </header>

      <section className="band yellow">
        <div className="wrap">
          <h2>Four costs your backtest ignores</h2>
          <div className="grid4">
            {costs.map((c) => (
              <article key={c.t}><Shape k={c.s} /><h3>{c.t}</h3><p>{c.d}</p></article>
            ))}
          </div>
        </div>
      </section>

      <section id="problem" className="band">
        <div className="wrap">
          <h2>Where paper returns disappear</h2>
          <div className="grid3">
            {problems.map((p) => (
              <article key={p.t} className="card"><Shape k={`${p.s} corner`} c={p.c} /><h3>{p.t}</h3><p>{p.d}</p></article>
            ))}
          </div>
        </div>
      </section>

      <section className="band red">
        <div className="wrap split">
          <div><h2>What the builder does</h2><p className="lede w">You set the rules. It reads live markets and answers the question every trader asks before clicking buy: can I get this done, and what will it cost me.</p></div>
          <ul className="feats">
            {feats.map(([t, d]) => (<li key={t}><span className="badge"><Check /></span><div><b>{t}</b><p>{d}</p></div></li>))}
          </ul>
        </div>
      </section>

      <section id="how" className="band">
        <div className="wrap">
          <h2>How it works</h2>
          <div className="grid4 steps">
            {steps.map(([t, d], i) => (
              <article key={t}><div className={`num n${i}`}><span>{i + 1}</span></div><h3>{t}</h3><p>{d}</p></article>
            ))}
          </div>
        </div>
      </section>

      <section id="faq" className="band blue">
        <div className="wrap faqwrap">
          <h2>Straight answers</h2>
          <div className="faq">
            {faqs.map(([q, a]) => (<details key={q}><summary>{q}</summary><p>{a}</p></details>))}
          </div>
        </div>
      </section>

      <section className="band yellow final">
        <i className="bg-circle" aria-hidden="true" /><i className="bg-square" aria-hidden="true" />
        <div className="wrap">
          <h2>Find out what your basket really costs.</h2>
          <Link href="/dashboard" className="btn black">Open dashboard</Link>
        </div>
      </section>

      <footer className="foot">Built for the CoinGecko Long Tail Hackathon, Trading track. Data from the CoinGecko API.</footer>
    </div>
  );
}
