// Execution engine. All numbers come from CoinGecko responses.
// Nothing is mocked: if a coin has no usable order book depth it is excluded and listed.

const BASE = (process.env.COINGECKO_BASE_URL || "https://api.coingecko.com/api/v3").trim().replace(/\/+$/, "");
const ROUTING_EFFICIENCY = 0.8; // we assume you capture 80% of the summed depth across venues
const CAPACITY_THRESHOLD = 0.01; // round trip cost ceiling used for "fits up to"
const cache = new Map();
// Wrapped majors, stablecoins and staking derivatives are not long-tail and report misleading supply on Solana.
const NOT_LONG_TAIL_SYMBOL = /^(w?eth|w?btc|cbbtc|tbtc|wsol|sol|usdc|usdt|usds|pyusd|usdy|usd1|dai|fdusd|jitosol|msol|bsol|jupsol|inf|bnsol|vsol|stsol|hsol|dsol|lsol)$/i;
const NOT_LONG_TAIL_NAME = /wrapped|wormhole|portal|staked|liquid staking|usd coin|tether|stablecoin/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function authHeaders() {
  const key = (process.env.COINGECKO_API_KEY || "").trim().replace(/^["']|["']$/g, "");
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
    if (!res.ok) {
      let detail = "";
      try {
        const raw = await res.text();
        try {
          const j = JSON.parse(raw);
          detail = j?.status?.error_message || (typeof j?.error === "string" ? j.error : j?.error?.status?.error_message) || raw;
        } catch { detail = raw; }
      } catch {}
      throw new Error(`CoinGecko returned ${res.status} for ${path}: ${String(detail).slice(0, 220)}${res.status === 401 || res.status === 403 ? " (auth or plan access issue)" : ""}`);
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
// Exchange mode: depth = USD needed to push price 2% (CoinGecko cost_to_move_*_usd, summed over venues).
// With uniform depth the average fill is ~1% worse after spending one full depth, so
// slippage ~ 1% * (size / depth), with a convex penalty once size exceeds depth.
// Solana pool mode (amm): constant product pool with quote reserve Q. Spending S moves
// you along the curve and you keep Q / (Q + S) of the value, so slippage = S / (S + Q).
function oneWay(size, d, side, feeBps) {
  const fee = feeBps / 10000;
  const depth = side === "buy" ? d.depthUp : d.depthDown;
  if (d.amm) {
    const slip = depth > 0 ? Math.min(0.95, size / (size + depth)) : 0.95;
    return { slip, half: 0, fee, total: Math.min(0.95, slip + fee) };
  }
  const x = depth > 0 ? size / depth : 10;
  const slip = Math.min(0.9, 0.01 * x * (1 + 0.5 * Math.max(0, x - 1)));
  const half = (d.spreadPct || 0) / 200;
  return { slip, half, fee, total: Math.min(0.95, slip + half + fee) };
}

function roundTrip(size, d, feeBps) {
  const b = oneWay(size, d, "buy", feeBps).total;
  const s = oneWay(size * (1 - b), d, "sell", feeBps).total;
  return 1 - (1 - b) * (1 - s);
}

function capacity(d, feeBps) {
  if (roundTrip(1, d, feeBps) > CAPACITY_THRESHOLD) return 0;
  let lo = 1, hi = 1e9;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (roundTrip(mid, d, feeBps) <= CAPACITY_THRESHOLD) lo = mid; else hi = mid;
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

// ---------- Solana pools (CoinGecko onchain API) ----------
async function getSolanaPools() {
  const results = await mapLimit([1, 2, 3, 4, 5, 6, 7, 8], 2, (page) =>
    cg("/onchain/networks/solana/pools", { include: "base_token,dex", page: String(page), sort: "h24_volume_usd_desc" })
  );
  const failed = results.find((r) => r && r.__error);
  if (failed) throw failed.__error;
  const out = [];
  for (const r of results) {
    const inc = new Map((r.included || []).map((x) => [x.id, x]));
    for (const p of r.data || []) {
      const a = p.attributes || {};
      const baseId = p.relationships?.base_token?.data?.id || "";
      const tok = inc.get(baseId)?.attributes || {};
      const dexId = p.relationships?.dex?.data?.id || "dex";
      const price = Number(a.base_token_price_usd);
      const reserve = Number(a.reserve_in_usd);
      const mcap = Number(a.market_cap_usd) || Number(a.fdv_usd) || 0;
      const symbol = (tok.symbol || (a.name || "").split("/")[0] || "?").trim();
      out.push({
        id: baseId.replace(/^solana_/, "") || a.address,
        mint: baseId.replace(/^solana_/, ""),
        pool: String(a.address || "").replace(/[^A-Za-z0-9]/g, ""),
        dex: dexId,
        symbol: symbol.toLowerCase(),
        name: tok.name || symbol,
        image: tok.image_url && tok.image_url !== "missing.png" ? tok.image_url : "",
        current_price: price,
        market_cap: mcap,
        total_volume: Number(a.volume_usd?.h24) || 0,
        reserve,
        price_change_percentage_7d_in_currency: Number(a.price_change_percentage?.h24),
      });
    }
  }
  const best = new Map();
  for (const c of out) {
    if (!c.mint || !c.pool) continue;
    const prev = best.get(c.mint);
    if (!prev || c.reserve > prev.reserve) best.set(c.mint, c);
  }
  return { all: out, pools: [...best.values()] };
}

function poolDepth(c) {
  const q = c.reserve / 2;
  if (!(q > 0)) return null;
  return { amm: true, depthUp: q, depthDown: q, venues: 1, topVenue: c.dex, topShare: 1, spreadPct: 0, spreadKnown: true };
}

async function getPoolPrices(pool, days) {
  const d = await cg(`/onchain/networks/solana/pools/${pool}/ohlcv/day`, { aggregate: "1", limit: String(days + 1), currency: "usd" }, 600000);
  const list = d?.data?.attributes?.ohlcv_list || [];
  const p = list.map((x) => [x[0] * 1000, Number(x[4])]).filter((x) => x[1] > 0).sort((a, b) => a[0] - b[0]);
  return p.length >= 5 ? p : null;
}

// ---------- main ----------
export async function buildBasket(input = {}) {
  const f = {
    source: input.source === "solana" ? "solana" : "cex",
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

  let universe, passed;
  if (f.source === "solana") {
    const sp = await getSolanaPools();
    universe = sp.all;
    passed = sp.pools.filter(
      (c) => c.current_price > 0 && !NOT_LONG_TAIL_SYMBOL.test(c.symbol) && !NOT_LONG_TAIL_NAME.test(c.name) && c.reserve >= 5000 && c.market_cap >= f.minMcap && c.market_cap <= f.maxMcap && c.total_volume >= f.minVol
    );
  } else {
    universe = await getUniverse(f.category);
    passed = universe.filter(
      (c) => c.current_price > 0 && c.market_cap >= f.minMcap && c.market_cap <= f.maxMcap && c.total_volume >= f.minVol
    );
  }
  const rankKey = {
    volume: (c) => c.total_volume,
    turnover: (c) => c.total_volume / c.market_cap,
    momentum: (c) => (Number.isFinite(c.price_change_percentage_7d_in_currency) ? c.price_change_percentage_7d_in_currency : -1e9),
  }[f.ranking];
  const candidates = [...passed].sort((a, b) => rankKey(b) - rankKey(a)).slice(0, f.count + 4);

  const loaded = await mapLimit(candidates, 3, async (c) => {
    if (f.source === "solana") return { c, depth: poolDepth(c), prices: await getPoolPrices(c.pool, f.lookback) };
    const [depth, prices] = await Promise.all([getDepth(c.id), getPrices(c.id, f.lookback)]);
    return { c, depth, prices };
  });

  const excluded = [];
  const usable = [];
  for (const item of loaded) {
    if (item.__error) { excluded.push({ id: "unknown", reason: item.__error.message }); continue; }
    const { c, depth, prices } = item;
    if (!depth) excluded.push({ id: c.id, symbol: c.symbol, name: c.name, reason: f.source === "solana" ? "No usable pool liquidity" : "No usable order book depth on CoinGecko tickers" });
    else if (!prices) excluded.push({ id: c.id, symbol: c.symbol, name: c.name, reason: "Not enough price history for the lookback" });
    else usable.push(item);
  }
  const chosen = usable.slice(0, f.count);
  usable.slice(f.count).forEach((u) => excluded.push({ id: u.c.id, symbol: u.c.symbol, name: u.c.name, reason: "Spare candidate, not needed" }));
  if (!chosen.length) {
    const firstErr = loaded.find((x) => x && x.__error);
    if (firstErr && loaded.every((x) => x && x.__error)) throw firstErr.__error;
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
    const buy = oneWay(S, d, "buy", f.feeBps);
    const held = S * (1 - buy.total);
    const r = prices[prices.length - 1][1] / prices[0][1];
    const V = held * r;
    const sell = oneWay(V, d, "sell", f.feeBps);
    const rt = roundTrip(S, d, f.feeBps);
    const cap = capacity(d, f.feeBps);
    return {
      id: c.id, symbol: c.symbol.toUpperCase(), name: c.name, image: c.image,
      price: c.current_price, mcap: c.market_cap, vol24: c.total_volume,
      mint: c.mint || null, pool: c.pool || null,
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
      const sell = oneWay(val, r, "sell", f.feeBps).total;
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
