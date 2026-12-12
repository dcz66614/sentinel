# VIDEO_SCRIPT.md — Sentinel demo (≤ 3 minutes, AI Agents track)

Target: under 3:00. Record the terminal with voiceover. Every number shown
must be from a real run — run the commands live while recording (with the
Analyst key in .env, so the onchain signals fill in). Narrate what the
live output actually says; do not read numbers from this script.

## 0:00–0:20 — The problem
- "You hear about a Solana token on X. Is it a real project or a trap?
  Checking means opening five tabs and trusting your gut."
- Show: a token mint address pasted into a terminal.

## 0:20–1:10 — Diligence, live
- Run: `node src/cli.js diligence So11111111111111111111111111111111111111112 --verify-onchain`
- Narrate the memo as it appears: price, 24h change, 7-day history,
  holders, top-pool liquidity, GT score.
- Point at the verdict: WATCH — the authorities are renounced, but the
  top 10 holders own most of the supply, and that is the one finding.
  "The score is not a vibe. Each point names its reason."
- Point at the Sources section: "Every number cites the API call it came
  from — c1, c2, c3. Nothing is invented, and anything the API could not
  answer is listed as not checked instead of being filled in."
- Run the same command for USDC (`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`)
  and show the contrast: live mint and freeze authority, AVOID verdict.
  "Same tool, same rules — a stablecoin with a live freeze switch scores
  worse than wrapped SOL. You can disagree with the weights. That is
  the point."

## 1:10–1:50 — Why did it move
- Run: `node src/cli.js move So11111111111111111111111111111111111111112`
- Narrate what the run shows: the 24h and 7-day moves, whether headlines
  line up with the move, and whether the move looks like one event or a
  drift. "When nothing explains it, the agent says so instead of
  guessing."

## 1:50–2:30 — The risk score, explained
- Show the risk table (README): mint authority +30, freeze +20, holder
  concentration, thin liquidity, GT score. "Each point has a reason in
  plain words, and every input traces to a CoinGecko call."
- Show the wallet command briefly.
- "No signing, no transactions, no funds. It only reads."

## 2:30–3:00 — Close
- "Sentinel: one command, one grounded memo. Built for Long Tail with
  the CoinGecko API on Solana."
- Show the repo + README. End card: repo URL, "Data: CoinGecko API".
