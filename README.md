# Sentinel — Solana token due-diligence agent

A small CLI agent for the **Long Tail hackathon (AI Agents track)**. Give it a
Solana token mint address and it writes a due-diligence memo from **live
CoinGecko API data** — price, 24h move, 7-day history, and (with an API key)
mint/freeze authority, holder concentration, pool liquidity and news — then
scores the token's risk with transparent reasons. Every number in the memo
cites the API call it came from.

It also explains sharp moves (`move`) and checks a wallet's holdings for
concentration risk (`wallet`).

Built 8 December 2026, during the hackathon build window (1–15 Dec 2026).
No part of it is a reskin of the Builder Kit recipes: Sentinel is per-token
risk research, not a wallet brief.

## Quick start

```bash
node src/cli.js diligence So11111111111111111111111111111111111111112
node src/cli.js move So11111111111111111111111111111111111111112
node src/cli.js wallet <solana-wallet-address>
```

Requirements: Node 18+. No dependencies, no build step, no install.

```bash
npm test   # 77 tests, all offline except the live smoke path (see below)
```

## Setup

1. Clone the repo and `cd sentinel`.
2. Copy `.env.example` to `.env` (optional — see below).
3. Run a command. Output is Markdown on stdout; add `--json` for
   machine-readable output or `--out <file>` to save it.

### API key (optional, recommended)

Without a key Sentinel uses CoinGecko's public endpoint and the classic
endpoints only. CoinGecko's **onchain endpoints require an API key** (they
return 401 without one), so mint/freeze authority, holder concentration,
pool liquidity, news, insights and wallet balances are unavailable keyless —
the memo lists them as "could not be checked" instead of inventing them.

With the hackathon Analyst key (claim one at
https://tally.so/r/4arjxO before 12 Dec 2026, 23:59 UTC):

```bash
cp .env.example .env
# edit .env: COINGECKO_API_KEY=<your key>
```

The key is read from `.env` or the environment and sent as the
`x-cg-pro-api-key` header. It is never printed, logged, or written into any
repo file. `.env` is git-ignored; only `.env.example` ships.

## How CoinGecko API is used

CoinGecko data is the core of the product — every number in every memo comes
from a CoinGecko call, and each one cites its call id (`[c1]`, `[c2]`, …) so
any figure traces back to the request that produced it. The memo ends with a
Sources section listing every call's path, HTTP status and timing.

| Data | Endpoint | Needs key? |
| --- | --- | --- |
| Token price, 24h change, volume, market cap | `GET /coins/solana/contract/{mint}` | No |
| 7-day price history | `GET /coins/{id}/market_chart` | No |
| SOL context price | `GET /simple/price` | No |
| Market context | `GET /global` | No |
| Token info: GT score, mint/freeze authority, holders | `GET /onchain/networks/solana/tokens/{address}/info` | Yes (Analyst) |
| Top pools + liquidity | `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | Yes (Analyst) |
| Top-10 holder concentration | `GET /onchain/networks/solana/tokens/{address}/top_holders` | Yes (Analyst) |
| Headlines for the token | `GET /news?coin_id={id}` | Yes (Analyst) |
| Short insights | `GET /insights?coin_id={id}` | Yes (Analyst) |
| Wallet holdings | `GET /onchain/wallets/{address}/balances?networks=solana` | Yes (Analyst) |

Base URL switches on the key: with `COINGECKO_API_KEY` the client uses
`https://pro-api.coingecko.com/api/v3`; without it,
`https://api.coingecko.com/api/v3`. Analyst+ calls that fail degrade
gracefully — the memo says "not available", it never fills the gap.

## How Solana is used

Solana is not a label on this project — it is the subject. Every token
checked is a Solana mint address, and every onchain signal is Solana onchain
data (CoinGecko onchain endpoints, network `solana`): mint and freeze
authorities, holder distribution, DEX pool liquidity and volume, wallet
balances. The optional `--verify-onchain` flag also checks the mint's token
supply directly against a Solana RPC node (`getTokenSupply`); if the RPC is
unreachable the memo says so plainly. The agent only reads — it never signs
a transaction, moves funds, or connects a wallet.

## Risk score

Computed by Sentinel from public data — it is **not** a CoinGecko field and
**not financial advice**. 0–100; ≥60 AVOID, 30–59 CAUTION, <30 WATCH.

| Signal | Points |
| --- | --- |
| Mint authority still live | +30 |
| Freeze authority still live | +20 |
| Top-10 holders > 50% / > 30% | +20 / +10 |
| Top-pool liquidity < $10k / < $50k | +15 / +5 |
| GT score < 30 / < 50 | +10 / +5 |
| \|24h change\| > 50% | +5 |

## Screenshots

Real runs against the live API, 12 Dec 2026, with the Analyst key — the
onchain signals (mint/freeze authority, holder concentration, pool
liquidity) are filled in, and every number cites its API call.

![Diligence memo for Wrapped SOL](demo/diligence-wsol.png)
![Diligence memo for USDC](demo/diligence-usdc.png)
![Why-did-it-move explainer for Wrapped SOL](demo/move-wsol.png)

## Demo video

2-minute walkthrough of real runs: https://www.youtube.com/watch?v=eKqEacHlqvw

## Attribution

_Data: CoinGecko API._ CoinGecko data is attributed wherever it is shown,
following the [CoinGecko attribution guide](https://brand.coingecko.com/resources/attribution-guide).

## License

MIT. See `LICENSE` (in the repo root).
