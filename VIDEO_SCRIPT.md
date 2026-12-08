# VIDEO_SCRIPT.md — Sentinel demo (≤ 3 minutes, AI Agents track)

Target: under 3:00. Record the terminal (or the screenshots in demo/) with
voiceover. Every number shown must be from a real run — re-run the commands
live while recording, or use the demo/*.md outputs captured 2026-12-08.

## 0:00–0:20 — The problem
- "You hear about a Solana token on X. Is it a real project or a trap?
  Checking means opening five tabs and trusting your gut."
- Show: a token mint address pasted into a terminal.

## 0:20–1:10 — Diligence, live
- Run: `node src/cli.js diligence So11111111111111111111111111111111111111112`
- Narrate the memo as it appears: price + 24h change, 7-day history,
  verdict WATCH with score 0/100.
- Point at the Sources section: "Every number cites the API call it came
  from — c1, c2. Nothing is invented."
- Point at "Could not be checked": "Without a key the onchain safety
  signals are honestly missing, not faked. With the Analyst key they fill
  in: mint authority, freeze authority, holder concentration, liquidity."
- Show the USDC memo briefly (`demo/diligence-usdc.png`) — same shape,
  different token.

## 1:10–1:50 — Why did it move
- Run: `node src/cli.js move So11111111111111111111111111111111111111112`
- Narrate: "SOL is down 5% in 24h, 19% in 7 days. No linked headlines in
  this run, and the move is spread over several days — so no single news
  event explains it. The agent says that instead of guessing."

## 1:50–2:30 — The risk score, explained
- Show the risk table (README): mint authority +30, freeze +20, holder
  concentration, thin liquidity. "Each point has a reason in plain words.
  You can disagree with it — that is the point."
- Show the wallet command and its honest Analyst-key notice.
- "No signing, no transactions, no funds. It only reads."

## 2:30–3:00 — Close
- "Sentinel: one command, one grounded memo. Built for Long Tail with the
  CoinGecko API on Solana."
- Show the repo + README. End card: repo URL, "Data: CoinGecko API".
