# Executable Long-Tail Basket Builder

Built for the CoinGecko Long Tail Hackathon, Trading track.

Build a basket of long-tail tokens from your own rules, then compare the paper return with the return you could realistically keep after slippage, spread and fees.

## Run it

1. `npm install`
2. `cp .env.example .env.local` and add a CoinGecko Demo API key (free from the CoinGecko developer dashboard)
3. `npm run dev`
4. Open http://localhost:3000

## Deploy

1. Push the folder to GitHub
2. Import it in Vercel
3. Add `COINGECKO_API_KEY` as an environment variable

## How it works

- Universe: `/coins/markets` (market cap, volume, price, 7d and 30d change), optionally filtered by CoinGecko category
- Depth: `/coins/{id}/tickers?depth=true`, which returns `cost_to_move_up_usd` and `cost_to_move_down_usd` per venue (USD needed to move price 2%) plus spreads. Summed over the top 12 live venues and haircut 20% for routing
- Price path: `/coins/{id}/market_chart` (daily)
- Slippage: about 1% x (order size / depth), convex once an order exceeds depth. Half the spread and your fee are added per side
- Paper return: weighted buy-and-hold at mid prices. Realizable return: entry cost, then exit cost on the value sold at each point
- Executability score: 100 x exp(-round trip bps / 150). "Fits up to" is the order size where a token's round trip reaches 100 bps

## Limits

- Depth is today's snapshot applied to the whole window
- Solana pool mode treats reserves as a constant product pool, so concentrated liquidity pools can be overstated
- Tokens with no usable depth are skipped and listed, never filled with guesses

## Solana mode

Switch "Liquidity source" to Solana DEX pools. The universe comes from `/onchain/networks/solana/pools` (top pools by 24h volume, with base token and dex), price history from `/onchain/networks/solana/pools/{pool}/ohlcv/day`. Each token is priced through its deepest pool. Slippage on a pool with quote reserve Q is S / (S + Q) for an order of S dollars. Exports include the Solana mint and pool address, and each token links to its pool on GeckoTerminal.
