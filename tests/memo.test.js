// Sentinel — memo rendering tests (pure, no I/O).
import test from "node:test";
import assert from "node:assert/strict";
import { renderDiligenceMemo, renderMoveMemo, renderWalletMemo } from "../src/memo.js";

function base(over = {}) {
  return {
    token: { address: "So11111111111111111111111111111111111111112", name: "Wrapped SOL", symbol: "SOL" },
    price: { usd: 150.25, change24h: 4.5, volume24h: 1_000_000, marketCapUsd: 75_000_000, callId: "c1" },
    info: { gtScore: 85, holders: 1_000_000, mintAuthority: { state: "renounced", address: null }, freezeAuthority: { state: "renounced", address: null }, callId: "c2" },
    pools: { top: [{ address: "pool1", name: "SOL/USDC", liquidityUsd: 5_000_000, volume24h: 2_000_000 }], callId: "c3" },
    holders: { top10Share: 0.2, callId: "c4" },
    history: { points: [[1796000000000, 140], [1796086400000, 155], [1796172800000, 150.25]], callId: "c5" },
    news: { items: [{ title: "SOL rallies", url: "https://example.com/a", publishedAt: "2026-12-08" }], callId: "c6" },
    insights: null,
    onchain: null,
    risk: { score: 0, verdict: "WATCH", findings: [], unavailable: [] },
    calls: [
      { id: "c1", method: "GET", path: "/onchain/simple/networks/solana/token_price/x", status: 200, ms: 120 },
      { id: "c2", method: "GET", path: "/onchain/networks/solana/tokens/x/info", status: 200, ms: 90 },
    ],
    generatedAt: "2026-12-08T08:00:00.000Z",
    ...over,
  };
}

test("diligence memo cites call ids and carries attribution + disclaimer", () => {
  const md = renderDiligenceMemo(base());
  assert.match(md, /## Verdict: WATCH \(risk score 0\/100\)/);
  assert.match(md, /\[c1\]/);
  assert.match(md, /\[c2\]/);
  assert.match(md, /Data: CoinGecko API/);
  assert.match(md, /Not financial advice/);
  assert.match(md, /## Sources/);
});

test("diligence memo reports missing data and unchecked news", () => {
  const d = base({
    price: { usd: null, change24h: null, volume24h: null, marketCapUsd: null, callId: "c1" },
    holders: { unavailable: "top holders not available (HTTP 403)" },
    news: { unavailable: "news not available (HTTP 403)" },
    pools: null,
    history: null,
  });
  const md = renderDiligenceMemo(d);
  assert.match(md, /n\/a/);
  assert.match(md, /headlines could not be checked/);
  assert.doesNotMatch(md, /undefined/);
  assert.doesNotMatch(md, /NaN/);
});

test("move memo says flat when the 24h move is under 5%", () => {
  const md = renderMoveMemo(base());
  assert.match(md, /No sharp move/);
});

test("move memo lists possible drivers when the move is sharp", () => {
  const d = base({ price: { usd: 200, change24h: 42.0, volume24h: 5_000_000, marketCapUsd: 90_000_000, callId: "c1" } });
  const md = renderMoveMemo(d);
  assert.match(md, /Possible drivers/);
  assert.match(md, /correlation, not proof/);
});

test("wallet memo reports unavailability honestly when the endpoint is gated", () => {
  const md = renderWalletMemo({
    wallet: { address: "abc", holdings: null, unavailable: "HTTP 403" },
    calls: [],
    generatedAt: "2026-12-08T08:00:00.000Z",
  });
  assert.match(md, /not available \(HTTP 403\)/);
  assert.match(md, /Analyst plan/);
});

test("wallet memo flags single-token concentration above 50%", () => {
  const md = renderWalletMemo({
    wallet: {
      address: "abc",
      holdings: [
        { name: "Token A", symbol: "A", valueUsd: 900, change24h: 1 },
        { name: "Token B", symbol: "B", valueUsd: 100, change24h: -1 },
      ],
      callId: "c1",
    },
    calls: [{ id: "c1", method: "GET", path: "/onchain/wallets/x/balances", status: 200, ms: 50 }],
    generatedAt: "2026-12-08T08:00:00.000Z",
  });
  assert.match(md, /Concentration flag/);
  assert.match(md, /90\.0% of this wallet/);
});
