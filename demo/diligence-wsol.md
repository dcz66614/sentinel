# Sentinel — due diligence: Wrapped SOL

**Token:** Wrapped SOL (wsol) — `So11111111111111111111111111111111111111112`
**Generated:** 2026-12-12T12:28:15.746Z

## Verdict: WATCH (risk score 20/100)

- **+20** — Top 10 addresses hold 59.6% of supply — concentration / dump risk. This includes liquidity-pool addresses and may overstate individual holder concentration. [c5]

## Key numbers

- Price: $58.02 [c1]
- 24h change: +1.12% [c1]
- 24h volume: $207,365,282 [c1]
- Market cap: $813,213,004 [c1]
- Top-pool liquidity: $1,846,764,672.03 [c4]
- GT score: 89.61 [c3]
- Holders: 3,924,162 [c3]
- Mint authority: renounced [c3]
- Freeze authority: renounced [c3]

## Top pools

- MONERO / SOL (HWwd82pM…) — liquidity $1,846,764,672.03, 24h volume $2,066,024.92 [c4]
- MONERO / SOL (7Bqxw8DR…) — liquidity $1,698,268,872.5, 24h volume $5,029,196.2 [c4]
- MONERO / SOL (E7g5wowF…) — liquidity $918,733,658.5, 24h volume $1,905,509.87 [c4]

## Holders — top 10 addresses hold 59.6% of supply [c5]

- #1 `5Q544fKr…` (LP) — 30.1%
- #2 `AVzP2GeR…` — 8.9%
- #3 `9DrvZvyW…` — 3.6%
- #4 `GpMZbSM2…` — 3.6%
- #5 `GugU1tP7…` — 3.4%
- #6 `7s1da8Dd…` — 2.8%
- #7 `HLnpSz9h…` — 2.0%
- #8 `8qbsG9r3…` — 2.0%
- #9 `FERjPVNE…` — 1.7%
- #10 `Czfq3xZZ…` (LP) — 1.4%

## Price history — last 7 days [c2]

- 7-day change: +7.66% (from $53.88 to $58.01, 169 points)
- 7-day high: $62.87; low: $53.88

## News [c6]

- [GTA 6 hacker suspected of dumping self-created meme coin ahead of official gameplay reveal, cashing out over $120,000.](https://lookonchain.com/feeds/70303) — 
- [Solana launches on XRP Ledger DEX, Axelar confirmed as sole Wrapped SOL issuer](https://en.coin-turk.com/solana-launches-on-xrp-ledger-dex-axelar-confirmed-as-sole-wrapped-sol-issuer/?utm_source=rss&utm_medium=rss&utm_campaign=solana-launches-on-xrp-ledger-dex-axelar-confirmed-as-sole-wrapped-sol-issuer) — 
- [Loopscale recovers $2.8M after weekend DeFi hack and bounty talks](https://cointelegraph.com/news/loopscale-recovers-funds-after-defi-exploit-hacker-negotiations?utm_source=rss_feed&utm_medium=rss&utm_campaign=rss_partner_inbound) — 
- [Crypto Trader Nets $17 Million From AI Coins: Here’s What He’s Buying Now](https://www.newsbtc.com/news/crypto-trader-17-million-ai-coins-buying-now/) — 

## On-chain verification — the wrapped-SOL native mint's mint-account supply reads 0 by design via Solana RPC getTokenSupply (api.mainnet-beta.solana.com) [r1]. CoinGecko market cap / price implies ~14,016,100 in circulation [c1]. Supply could not be verified from the mint account.

## Sources

- c1: GET /coins/solana/contract/So11111111111111111111111111111111111111112 — HTTP 200 (1074 ms)
- c2: GET /coins/wrapped-solana/market_chart?vs_currency=usd&days=7 — HTTP 200 (210 ms)
- c3: GET /onchain/networks/solana/tokens/So11111111111111111111111111111111111111112/info — HTTP 200 (265 ms)
- c4: GET /onchain/networks/solana/tokens/So11111111111111111111111111111111111111112?include=top_pools — HTTP 200 (306 ms)
- c5: GET /onchain/networks/solana/tokens/So11111111111111111111111111111111111111112/top_holders — HTTP 200 (276 ms)
- c6: GET /news?coin_id=wrapped-solana&per_page=5 — HTTP 200 (300 ms)
- c7: GET /insights?coin_id=wrapped-solana&per_page=5 — HTTP 200 (389 ms)
- r1: POST getTokenSupply So11111111111111111111111111111111111111112 via api.mainnet-beta.solana.com — HTTP 200 (704 ms)

_Data: CoinGecko API._
_Not financial advice. The risk score and verdict are computed by Sentinel from public data; they are not CoinGecko fields. Do your own research._
