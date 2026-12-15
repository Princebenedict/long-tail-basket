"use client";
import { useMemo, useState } from "react";
import GapChart from "./GapChart";
import Logo from "./Logo";

const THEMES = [
  { v: "", l: "Any theme" },
  { v: "artificial-intelligence", l: "AI" },
  { v: "meme-token", l: "Memes" },
  { v: "depin", l: "DePIN" },
  { v: "gaming", l: "Gaming" },
  { v: "real-world-assets-rwa", l: "Real world assets" },
  { v: "decentralized-finance-defi", l: "DeFi" },
  { v: "solana-ecosystem", l: "Solana ecosystem" },
  { v: "base-ecosystem", l: "Base ecosystem" },
];
const BANDS = [
  { l: "Micro, 5M to 50M", min: 5e6, max: 50e6 },
  { l: "Small, 50M to 250M", min: 50e6, max: 250e6 },
  { l: "Lower mid, 250M to 1B", min: 250e6, max: 1e9 },
];
const SIZES = [5e3, 10e3, 25e3, 50e3, 100e3, 250e3, 500e3, 1e6];
const VOLS = [100e3, 250e3, 500e3, 1e6];

const usd = (n) => {
  if (!Number.isFinite(n)) return "n/a";
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e3) return `$${(n / 1e3).toFixed(a >= 1e4 ? 0 : 1)}K`;
  return `$${n.toFixed(0)}`;
};
const pct = (v, d = 1) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(d)}%`;
const tier = (s) => (s >= 70 ? "clean" : s >= 40 ? "workable" : "thin");
const tierLabel = { clean: "Clean fill", workable: "Workable", thin: "Thin book" };

export default function Dashboard() {
  const [f, setF] = useState({ source: "cex", category: "", band: 1, vol: 1, count: 8, weighting: "equal", ranking: "volume", size: 2, lookback: 30, feeBps: 10 });
  const [state, setState] = useState({ status: "idle" });
  const [copied, setCopied] = useState("");
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === "range" || e.target.tagName === "SELECT" ? (isNaN(e.target.value) || e.target.value === "" ? e.target.value : Number(e.target.value)) : e.target.value }));

  async function build(e) {
    e?.preventDefault();
    setState({ status: "loading" });
    try {
      const res = await fetch("/api/basket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: f.source, category: f.source === "solana" ? "" : f.category, minMcap: BANDS[f.band].min, maxMcap: BANDS[f.band].max, minVol: VOLS[f.vol],
          count: f.count, weighting: f.weighting, ranking: f.ranking, sizeUsd: SIZES[f.size], lookback: f.lookback, feeBps: f.feeBps,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed");
      setState({ status: "done", data });
    } catch (err) {
      setState({ status: "error", message: err.message });
    }
  }

  const data = state.status === "done" && !state.data.empty ? state.data : null;

  const exportText = useMemo(() => {
    if (!data) return {};
    const rows = data.rows;
    return {
      list: rows.map((r) => `${r.symbol}  ${(r.weight * 100).toFixed(1)}%  ${usd(r.allocUsd)}  round trip ${r.roundTripBps.toFixed(0)} bps`).join("\n"),
      json: JSON.stringify({ generatedAt: data.asOf, sizeUsd: data.filters.sizeUsd, lookbackDays: data.filters.lookback, components: rows.map((r) => ({ id: r.id, symbol: r.symbol, weight: +r.weight.toFixed(4), allocUsd: Math.round(r.allocUsd), roundTripBps: Math.round(r.roundTripBps) })) }, null, 2),
      csv: ["symbol,coingecko_id,solana_mint,pool,weight,alloc_usd,buy_bps,sell_bps,round_trip_bps,capacity_usd,paper_return,realizable_return,score",
        ...rows.map((r) => [r.symbol, r.id, r.mint || "", r.pool || "", r.weight.toFixed(4), r.allocUsd.toFixed(0), r.buyBps.toFixed(1), r.sellBps.toFixed(1), r.roundTripBps.toFixed(1), r.capacityUsd.toFixed(0), r.theoRet.toFixed(4), r.realRet.toFixed(4), r.score].join(","))].join("\n"),
    };
  }, [data]);

  async function copy(kind) {
    try { await navigator.clipboard.writeText(exportText[kind]); setCopied(kind); setTimeout(() => setCopied(""), 1600); } catch { setCopied("fail"); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([exportText.csv], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "long-tail-basket.csv" });
    a.click(); URL.revokeObjectURL(url);
  }

  const cost = data?.cost;
  const costTotal = cost ? cost.entrySlip + cost.exitSlip + cost.spread + cost.fees : 0;
  const parts = cost ? [
    ["Entry slippage", cost.entrySlip, "c1"], ["Exit slippage", cost.exitSlip, "c2"],
    ["Spread", cost.spread, "c3"], ["Fees", cost.fees, "c4"],
  ] : [];

  return (
    <div className="app">
      <header className="appbar">
        <a href="/" className="brand"><Logo size={24} />Basket Builder</a>
        <span className="appnote">Prices, volume and order book depth from CoinGecko</span>
      </header>

      <div className="layout">
        <form className="panel controls" onSubmit={build}>
          <h2>Basket rules</h2>
          <label>Liquidity source
            <select value={f.source} onChange={(e) => setF((p) => ({ ...p, source: e.target.value, feeBps: e.target.value === "solana" ? 25 : 10 }))}>
              <option value="cex">Exchange order books</option>
              <option value="solana">Solana DEX pools (onchain)</option>
            </select>
          </label>
          <label>Theme
            <select value={f.category} onChange={set("category")} disabled={f.source === "solana"}>{THEMES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select>
          </label>
          <label>Market cap band
            <select value={f.band} onChange={set("band")}>{BANDS.map((b, i) => <option key={i} value={i}>{b.l}</option>)}</select>
          </label>
          <label>Minimum 24h volume
            <select value={f.vol} onChange={set("vol")}>{VOLS.map((v, i) => <option key={i} value={i}>{usd(v)}</option>)}</select>
          </label>
          <label>Pick tokens by
            <select value={f.ranking} onChange={set("ranking")}>
              <option value="volume">Highest 24h volume</option>
              <option value="turnover">Highest volume to market cap</option>
              <option value="momentum">{f.source === "solana" ? "Strongest 24h momentum" : "Strongest 7d momentum"}</option>
            </select>
          </label>
          <label>Components <output>{f.count}</output>
            <input type="range" min="3" max="12" value={f.count} onChange={set("count")} />
          </label>
          <label>Weighting
            <select value={f.weighting} onChange={set("weighting")}>
              <option value="equal">Equal weight</option>
              <option value="liquidity">Follow order book depth</option>
              <option value="sqrtcap">Square root of market cap</option>
            </select>
          </label>

          <h2>Execution</h2>
          <label>Basket size <output>{usd(SIZES[f.size])}</output>
            <input type="range" min="0" max={SIZES.length - 1} value={f.size} onChange={set("size")} />
          </label>
          <label>Holding window
            <select value={f.lookback} onChange={set("lookback")}>
              <option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option>
            </select>
          </label>
          <label>Fee per side <output>{f.feeBps} bps</output>
            <input type="range" min="0" max="60" step="5" value={f.feeBps} onChange={set("feeBps")} />
          </label>
          <button className="go" type="submit" disabled={state.status === "loading"}>
            {state.status === "loading" ? "Reading order books" : "Build basket"}
          </button>
        </form>

        <main className="results" aria-live="polite">
          {state.status === "idle" && (
            <div className="empty">
              <h3>No basket yet</h3>
              <p>Pick a theme and a size, then build. You will see what the basket returned on paper and what you could have kept after paying to get in and out.</p>
            </div>
          )}
          {state.status === "loading" && (
            <div className="empty"><div className="scan" /><h3>Pulling markets, order book depth and price history</h3><p>This reads one depth snapshot and one price series per token, so a basket can take 20 to 40 seconds on a free key.</p></div>
          )}
          {state.status === "error" && (
            <div className="empty err"><h3>The basket could not be built</h3><p>{state.message}</p></div>
          )}
          {state.status === "done" && state.data.empty && (
            <div className="empty">
              <h3>No tokens passed the rules</h3>
              <p>{state.data.passedCount} of {state.data.universeCount} tokens matched the filters, and none had usable order book depth. Widen the market cap band or lower the volume floor.</p>
            </div>
          )}

          {data && (
            <div className="out">
              <section className="kpis">
                <div className="kpi theo"><span>Paper return</span><strong>{pct(data.totals.theoRet)}</strong><em>{data.filters.lookback} day hold, mid prices</em></div>
                <div className="kpi real"><span>Realizable return</span><strong>{pct(data.totals.realRet)}</strong><em>after entry and exit costs</em></div>
                <div className="kpi gap"><span>Execution drag</span><strong>{usd(data.totals.dragUsd)}</strong><em>{((data.totals.theoRet - data.totals.realRet) * 100).toFixed(1)} pts of return lost</em></div>
                <div className="kpi"><span>Round trip cost</span><strong>{data.totals.roundTripBps.toFixed(0)} bps</strong><em>weighted, at {usd(data.filters.sizeUsd)}</em></div>
                <div className="kpi"><span>Basket fits up to</span><strong>{usd(data.totals.basketCapacity)}</strong><em>before any leg passes 100 bps round trip</em></div>
              </section>

              {data.rows.length < data.filters.count && (
                <section className="notice">
                  <b>Only {data.rows.length} of {data.filters.count} requested tokens passed.</b> Widen the market cap band, lower the minimum volume or use a smaller component count to fill the basket.
                </section>
              )}

              <section className="panel">
                <div className="phead">
                  <h2>Paper versus realizable</h2>
                  <div className="legend"><i className="k-theo" />Paper<i className="k-real" />Realizable<i className="k-gap" />Cost gap</div>
                </div>
                <GapChart series={data.series} />
              </section>

              <section className="panel">
                <div className="phead"><h2>Components</h2><span className="sub">Sorted by how cleanly they fill</span></div>
                <div className="tablewrap">
                  <table>
                    <thead><tr><th>Token</th><th>Weight</th><th>Size</th><th>{data.filters.source === "solana" ? "Pool depth" : "2% depth"}</th><th>Round trip</th><th>Paper</th><th>Realizable</th><th>Fits up to</th><th>Executability</th></tr></thead>
                    <tbody>
                      {data.rows.map((r, i) => (
                        <tr key={r.id}>
                          <td><div className="tok">{r.image && <img src={r.image} alt="" width="22" height="22" />}<div>{r.pool ? <a className="toklink" href={`https://www.geckoterminal.com/solana/pools/${r.pool}`} target="_blank" rel="noreferrer"><b>{r.symbol}</b></a> : <b>{r.symbol}</b>}<small>{r.name}</small></div>{i < 3 && <span className="best">Top fill</span>}</div></td>
                          <td>{(r.weight * 100).toFixed(1)}%</td>
                          <td>{usd(r.allocUsd)}</td>
                          <td title={`Buy side ${usd(r.depthUp)}, sell side ${usd(r.depthDown)}. ${r.venues} venues, ${(r.topShare * 100).toFixed(0)}% of volume on ${r.topVenue}`}>{usd(Math.min(r.depthUp, r.depthDown))}</td>
                          <td>{r.roundTripBps.toFixed(0)} bps</td>
                          <td className="c-theo">{pct(r.theoRet)}</td>
                          <td className="c-real">{pct(r.realRet)}</td>
                          <td>{r.capacityUsd > 0 ? usd(r.capacityUsd) : "none"}</td>
                          <td><div className={`score ${tier(r.score)}`}><div className="bar"><div style={{ width: `${r.score}%` }} /></div><span>{r.score}</span><small>{tierLabel[tier(r.score)]}</small></div></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <div className="two">
                <section className="panel">
                  <div className="phead"><h2>Where the return went</h2><span className="sub">Impact on final value</span></div>
                  <div className="stack">{parts.map(([n, v, c]) => <div key={n} className={c} style={{ flexGrow: Math.max(v, 0.0001) }} title={`${n} ${usd(v)}`} />)}</div>
                  <ul className="costs">
                    {parts.map(([n, v, c]) => (
                      <li key={n}><i className={c} /><span>{n}</span><b>{usd(v)}</b><em>{costTotal ? ((v / costTotal) * 100).toFixed(0) : 0}%</em></li>
                    ))}
                    <li className="total"><span>Total drag</span><b>{usd(costTotal)}</b></li>
                  </ul>
                </section>

                <section className="panel">
                  <div className="phead"><h2>Take it with you</h2></div>
                  <div className="exports">
                    <button onClick={() => copy("list")}>{copied === "list" ? "Copied" : "Copy list"}</button>
                    <button onClick={() => copy("json")}>{copied === "json" ? "Copied" : "Copy JSON"}</button>
                    <button onClick={download}>Download CSV</button>
                  </div>
                  <pre className="preview">{exportText.list}</pre>
                </section>
              </div>

              <section className="method">
                <h3>How these numbers are built</h3>
                {data.filters.source === "solana" ? (
                  <p>{data.passedCount} Solana tokens passed your filters, drawn from the top {data.universeCount} pools by 24h volume on the CoinGecko onchain API. Each token is priced through its deepest pool. Pool reserves are split evenly between the two sides, and slippage follows a constant product curve: spending S against a quote reserve Q keeps Q / (S + Q) of the value, then your swap fee is added. Paper return uses daily pool closes. Realizable return applies entry cost, then exit cost on the value sold on each day. Concentrated liquidity pools can hold less usable depth near the price than their total reserves suggest, and reserves are today's snapshot, so older windows may overstate liquidity. This is an estimate, not a quote.</p>
                ) : (
                  <p>{data.passedCount} of {data.universeCount} tokens passed your filters. Depth is the USD needed to move price 2% on each venue, summed across the top venues and haircut by 20% for routing. Slippage grows with order size relative to that depth, and gets worse once an order exceeds it. Half the quoted spread and your fee are added on each side. Paper return uses daily mid prices. Realizable return applies entry cost, then exit cost on the value you would be selling on each day. Depth is today's snapshot, so older windows may overstate how liquid the book was. This is an estimate, not a quote.</p>
                )}
                {data.excluded.filter((e) => !e.reason.startsWith("Spare")).length > 0 && (
                  <p className="muted">Skipped for missing data: {data.excluded.filter((e) => !e.reason.startsWith("Spare")).map((e) => `${(e.symbol || e.id).toString().toUpperCase()} (${e.reason.toLowerCase()})`).join(", ")}.</p>
                )}
                <p className="muted">Data as of {new Date(data.asOf).toLocaleString()}.</p>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
