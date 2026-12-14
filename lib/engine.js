// Execution engine. All numbers come from CoinGecko responses.
// Nothing is mocked: if a coin has no usable order book depth it is excluded and listed.

const BASE = (process.env.COINGECKO_BASE_URL || "https://api.coingecko.com/api/v3").replace(/\/$/, "");
const ROUTING_EFFICIENCY = 0.8; // we assume you capture 80% of the summed depth across venues
const CAPACITY_THRESHOLD = 0.01; // round trip cost ceiling used for "fits up to"
const cache = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function authHeaders() {
  const key = process.env.COINGECKO_API_KEY;
  const h = { accept: "application/json" };
  if (key) h[BASE.includes("pro-api") ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = key;
  return h;
}

async function cg(path, params = {}, ttl = 300000) {
  const qs = Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%2C/g, ",")}`)
    .join("&");
  const url = `${BASE}${path}${qs ? "?" + qs : ""}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.data;
  let lastErr = new Error("CoinGecko request failed");
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: authHeaders(), cache: "no-store" });
    if (res.status === 429) {
      lastErr = new Error("CoinGecko rate limit reached. Add a Demo API key in .env.local or try again in a minute.");
      await sleep(2500 * (attempt + 1));
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error("CoinGecko rejected the API key. Check COINGECKO_API_KEY and COINGECKO_BASE_URL.");
    }
    if (!res.ok) {
      let detail = "";
      try {
        const raw = await res.text();
        try {
          const j = JSON.parse(raw);
          detail = j?.status?.error_message || (typeof j?.error === "string" ? j.error : j?.error?.status?.error_message) || raw;
        } catch { detail = raw; }
      } catch {}
      throw new Error(`CoinGecko returned ${res.status} for ${path}: ${String(detail).slice(0, 200)}`);
    }
    const data = await res.json();
    cache.set(url, { at: Date.now(), data });
    return data;
  }
  throw lastErr;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        try { out[k] = await fn(items[k], k); } catch (e) { out[k] = { __error: e }; }
      }
    })
  );
  return out;
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

// ---------- execution model ----------
// depth = USD needed to push price 2% (CoinGecko cost_to_move_*_usd, summed over venues).
// With uniform depth the average fill is ~1% worse after spending one full depth, so
// slippage ~ 1% * (size / depth), with a convex penalty once size exceeds depth.
function oneWay(size, depth, spreadPct, feeBps) {
  const x = depth > 0 ? size / depth : 10;
  const slip = Math.min(0.9, 0.01 * x * (1 + 0.5 * Math.max(0, x - 1)));
  const half = (spreadPct || 0) / 200;
  const fee = feeBps / 10000;
  return { slip, half, fee, total: Math.min(0.95, slip + half + fee) };
}

function roundTrip(size, dUp, dDown, spreadPct, feeBps) {
  const b = oneWay(size, dUp, spreadPct, feeBps).total;
  const s = oneWay(size * (1 - b), dDown, spreadPct, feeBps).total;
  return 1 - (1 - b) * (1 - s);
}

function capacity(dUp, dDown, spreadPct, feeBps) {
  if (roundTrip(1, dUp, dDown, spreadPct, feeBps) > CAPACITY_THRESHOLD) return 0;
  let lo = 1, hi = 1e9;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (roundTrip(mid, dUp, dDown, spreadPct, feeBps) <= CAPACITY_THRESHOLD) lo = mid; else hi = mid;
  }
  return lo;
}

// ---------- data ----------
async function getUniverse(category) {
  const pages = category ? [1, 2] : [1, 2, 3, 4];
  const results = await mapLimit(pages, 2, (page) =>
    cg("/coins/markets", {
      vs_currency: "usd",
      order: "market_cap_desc",
      per_page: "250",
      page: String(page),
      sparkline: "false",
      price_change_percentage: "7d,30d",
      ...(category ? { category } : {}),
    })
  );
  const failed = results.find((r) => r && r.__error);
  if (failed) throw failed.__error;
  return results.flat();
}

async function getDepth(id) {
  const d = await cg(`/coins/${id}/tickers`, { depth: "true", order: "volume_desc", include_exchange_logo: "false" }, 600000);
  const t = (d.tickers || [])
    .filter((x) => !x.is_stale && !x.is_anomaly && x.cost_to_move_up_usd > 0 && x.cost_to_move_down_usd > 0 && x.converted_volume?.usd > 0)
    .slice(0, 12);
  if (!t.length) return null;
  const sum = (f) => t.reduce((a, x) => a + f(x), 0);
  const vol = sum((x) => x.converted_volume.usd);
  const withSpread = t.filter((x) => Number.isFinite(x.bid_ask_spread_percentage));
  const spreadVol = withSpread.reduce((a, x) => a + x.converted_volume.usd, 0);
  const spreadPct = spreadVol > 0 ? withSpread.reduce((a, x) => a + x.bid_ask_spread_percentage * x.converted_volume.usd, 0) / spreadVol : 0;
  return {
    depthUp: sum((x) => x.cost_to_move_up_usd) * ROUTING_EFFICIENCY,
    depthDown: sum((x) => x.cost_to_move_down_usd) * ROUTING_EFFICIENCY,
    venues: new Set(t.map((x) => x.market?.name)).size,
    topVenue: t[0].market?.name || "unknown",
    topShare: t[0].converted_volume.usd / vol,
    spreadPct,
    spreadKnown: withSpread.length > 0,
  };
}

async function getPrices(id, days) {
  const d = await cg(`/coins/${id}/market_chart`, { vs_currency: "usd", days: String(days), interval: "daily" }, 600000);
  const p = (d.prices || []).filter((x) => x[1] > 0);
  return p.length >= 5 ? p : null;
}

// ---------- main ----------
export async function buildBasket(input = {}) {
  const f = {
    category: typeof input.category === "string" ? input.category.replace(/[^a-z0-9-]/gi, "") : "",
    minMcap: clamp(num(input.minMcap, 10e6), 0, 1e12),
    maxMcap: clamp(num(input.maxMcap, 500e6), 0, 1e12),
    minVol: clamp(num(input.minVol, 250e3), 0, 1e12),
    count: clamp(Math.round(num(input.count, 8)), 3, 12),
    weighting: ["equal", "liquidity", "sqrtcap"].includes(input.weighting) ? input.weighting : "equal",
    ranking: ["volume", "turnover", "momentum"].includes(input.ranking) ? input.ranking : "volume",
    sizeUsd: clamp(num(input.sizeUsd, 25000), 500, 1e8),
    lookback: [7, 30, 90].includes(Number(input.lookback)) ? Number(input.lookback) : 30,
    feeBps: clamp(num(input.feeBps, 10), 0, 200),
  };

  const universe = await getUniverse(f.category);
  const passed = universe.filter(
    (c) => c.current_price > 0 && c.market_cap >= f.minMcap && c.market_cap <= f.maxMcap && c.total_volume >= f.minVol
  );
  const rankKey = {
    volume: (c) => c.total_volume,
    turnover: (c) => c.total_volume / c.market_cap,
    momentum: (c) => c.price_change_percentage_7d_in_currency ?? -1e9,
  }[f.ranking];
  const candidates = [...passed].sort((a, b) => rankKey(b) - rankKey(a)).slice(0, f.count + 4);

  const loaded = await mapLimit(candidates, 3, async (c) => {
    const [depth, prices] = await Promise.all([getDepth(c.id), getPrices(c.id, f.lookback)]);
    return { c, depth, prices };
  });

  const excluded = [];
  const usable = [];
  for (const item of loaded) {
    if (item.__error) { excluded.push({ id: "unknown", reason: item.__error.message }); continue; }
    const { c, depth, prices } = item;
    if (!depth) excluded.push({ id: c.id, symbol: c.symbol, name: c.name, reason: "No usable order book depth on CoinGecko tickers" });
    else if (!prices) excluded.push({ id: c.id, symbol: c.symbol, name: c.name, reason: "Not enough price history for the lookback" });
    else usable.push(item);
  }
  const chosen = usable.slice(0, f.count);
  usable.slice(f.count).forEach((u) => excluded.push({ id: u.c.id, symbol: u.c.symbol, name: u.c.name, reason: "Spare candidate, not needed" }));
  if (!chosen.length) {
    return { empty: true, filters: f, universeCount: universe.length, passedCount: passed.length, excluded, asOf: new Date().toISOString() };
  }

  const raw = chosen.map((x) =>
    f.weighting === "liquidity" ? Math.min(x.depth.depthUp, x.depth.depthDown)
    : f.weighting === "sqrtcap" ? Math.sqrt(x.c.market_cap)
    : 1
  );
  const rawSum = raw.reduce((a, b) => a + b, 0);

  const rows = chosen.map((x, i) => {
    const { c, depth: d, prices } = x;
    const w = raw[i] / rawSum;
    const S = f.sizeUsd * w;
    const buy = oneWay(S, d.depthUp, d.spreadPct, f.feeBps);
    const held = S * (1 - buy.total);
    const r = prices[prices.length - 1][1] / prices[0][1];
    const V = held * r;
    const sell = oneWay(V, d.depthDown, d.spreadPct, f.feeBps);
    const rt = roundTrip(S, d.depthUp, d.depthDown, d.spreadPct, f.feeBps);
    const cap = capacity(d.depthUp, d.depthDown, d.spreadPct, f.feeBps);
    return {
      id: c.id, symbol: c.symbol.toUpperCase(), name: c.name, image: c.image,
      price: c.current_price, mcap: c.market_cap, vol24: c.total_volume,
      weight: w, allocUsd: S, ...d,
      buyBps: buy.total * 1e4, sellBps: sell.total * 1e4, roundTripBps: rt * 1e4,
      score: Math.round(100 * Math.exp(-(rt * 1e4) / 150)),
      capacityUsd: cap,
      theoRet: r - 1, realRet: (V * (1 - sell.total)) / S - 1,
      _buy: buy, _sell: sell, _S: S, _V: V, _r: r, _prices: prices,
    };
  });

  // series: align on trailing n daily points
  const n = Math.min(...rows.map((r) => r._prices.length));
  const series = [];
  for (let k = 0; k < n; k++) {
    let theo = 0, real = 0, t = 0;
    for (const r of rows) {
      const p = r._prices;
      const pt = p[p.length - n + k];
      const ratio = pt[1] / p[p.length - n][1];
      const held = r._S * (1 - r._buy.total);
      const val = held * ratio;
      const sell = oneWay(val, r.depthDown, r.spreadPct, f.feeBps).total;
      theo += r._S * ratio;
      real += val * (1 - sell);
      t = pt[0];
    }
    series.push({ t, theo: theo / f.sizeUsd - 1, real: real / f.sizeUsd - 1 });
  }

  // cost breakdown in impact on final value
  const cost = { entrySlip: 0, exitSlip: 0, spread: 0, fees: 0 };
  let theoFinal = 0, realFinal = 0;
  for (const r of rows) {
    const { _buy: b, _sell: s, _S: S, _r: ratio } = r;
    const endIfNoCost = S * ratio;
    theoFinal += endIfNoCost;
    realFinal += r._V * (1 - s.total);
    cost.entrySlip += endIfNoCost * b.slip;
    cost.spread += endIfNoCost * b.half + r._V * s.half;
    cost.fees += endIfNoCost * b.fee + r._V * s.fee;
    cost.exitSlip += r._V * s.slip;
  }
  const rtTotal = rows.reduce((a, r) => a + r.roundTripBps * r.weight, 0);
  const basketCapacity = Math.min(...rows.map((r) => (r.weight > 0 ? r.capacityUsd / r.weight : Infinity)));

  rows.forEach((r) => { delete r._buy; delete r._sell; delete r._S; delete r._V; delete r._r; delete r._prices; });
  rows.sort((a, b) => b.score - a.score);

  return {
    empty: false,
    asOf: new Date().toISOString(),
    filters: f,
    universeCount: universe.length,
    passedCount: passed.length,
    rows, series, excluded, cost,
    totals: {
      theoRet: theoFinal / f.sizeUsd - 1,
      realRet: realFinal / f.sizeUsd - 1,
      dragUsd: theoFinal - realFinal,
      roundTripBps: rtTotal,
      basketCapacity,
    },
  };
}