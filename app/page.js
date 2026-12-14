import Link from "next/link";

function HeroArt() {
  return (
    <figure className="heroart">
      <svg viewBox="0 0 560 340" role="img" aria-label="Illustration: a paper return curve above a lower realizable return curve, with the gap shaded">
        <defs>
          <linearGradient id="g" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#FF4D8D" stopOpacity=".42" />
            <stop offset="1" stopColor="#FF4D8D" stopOpacity=".08" />
          </linearGradient>
        </defs>
        <path d="M30 290 L560 290" className="a-base" />
        <path className="a-gap" d="M30 270 C120 255 170 200 240 170 S400 90 540 40 L540 150 C440 165 380 190 300 205 S130 270 30 276Z" fill="url(#g)" />
        <path className="a-theo" d="M30 270 C120 255 170 200 240 170 S400 90 540 40" />
        <path className="a-real" d="M30 276 C130 270 190 245 300 205 S440 165 540 150" />
        <circle cx="540" cy="40" r="6" className="a-dot-theo" />
        <circle cx="540" cy="150" r="6" className="a-dot-real" />
        <text x="528" y="26" textAnchor="end" className="a-label t">On paper</text>
        <text x="528" y="176" textAnchor="end" className="a-label r">After the fills</text>
        <text x="420" y="104" className="a-label g">what slippage took</text>
      </svg>
      <figcaption>Illustration of the idea. Not market data.</figcaption>
    </figure>
  );
}

export default function Home() {
  return (
    <div className="land">
      <nav className="nav">
        <span className="brand">Basket Builder</span>
        <Link href="/dashboard" className="navcta">Open dashboard</Link>
      </nav>

      <section className="hero">
        <div className="herotext">
          <h1>A basket is only as good as its exit.</h1>
          <p className="lede">Long-tail indices look great in a backtest because the backtest trades at the mid price, in any size, for free. Real order books do not. Build a basket, then see the return you could actually have kept.</p>
          <div className="ctas">
            <Link href="/dashboard" className="btn primary">Build a basket</Link>
            <a href="#problem" className="btn ghost">See the problem</a>
          </div>
        </div>
        <HeroArt />
      </section>

      <section id="problem" className="block">
        <h2>Where paper returns disappear</h2>
        <div className="cols">
          <article>
            <h3>The book is thinner than the chart</h3>
            <p>A token can show a healthy market cap and still have a few tens of thousands of dollars within 2% of the price. Put a larger order through it and you pay up for every dollar past that point.</p>
          </article>
          <article>
            <h3>Spread and fees are paid twice</h3>
            <p>You cross the spread to get in and again to get out. On small tokens that is often a bigger number than people expect, and it does not show up on a price chart.</p>
          </article>
          <article>
            <h3>The exit is the harder trade</h3>
            <p>If the basket worked, you are selling a larger position into the same book you bought from. Sizing by what the market can absorb matters more than picking one more winner.</p>
          </article>
        </div>
      </section>

      <section className="block split">
        <div>
          <h2>What the builder does</h2>
          <p className="lede2">You set the rules. It reads live markets and answers the question a trader asks before clicking buy: can I get this done, and what will it cost me.</p>
        </div>
        <ul className="feats">
          <li><b>Builds from your rules.</b> Pick a theme, a market cap band, a volume floor and how to rank candidates.</li>
          <li><b>Reads real depth.</b> Uses CoinGecko order book depth per venue, the dollars needed to move price 2%, to estimate slippage at your size.</li>
          <li><b>Shows both outcomes.</b> Paper return in steel, realizable return in amber, and the gap between them shaded so the cost cannot be missed.</li>
          <li><b>Points at what fills.</b> Every token gets an executability score and a size it can take within 100 bps round trip.</li>
          <li><b>Exports the result.</b> Copy the list or JSON, or download a CSV with weights and costs.</li>
        </ul>
      </section>

      <section className="block honest">
        <h2>Estimates, stated plainly</h2>
        <p>Depth is a current snapshot applied to the holding window, and routing across venues is assumed to capture 80% of the summed depth. These are models built on CoinGecko data, shown with their assumptions on the dashboard. Treat them as a way to compare baskets and sizes, not as a quote.</p>
      </section>

      <section className="final">
        <h2>Find out what your basket really costs.</h2>
        <Link href="/dashboard" className="btn primary">Open dashboard</Link>
      </section>
      <footer className="foot">Built for the CoinGecko Long Tail Hackathon, Trading track. Data from the CoinGecko API.</footer>
    </div>
  );
}
