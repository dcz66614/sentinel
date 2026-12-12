// Sentinel — honest-degradation regression tests (Astra review, 2026-12-12).
//
// The product promise under test: when the API cannot support a number, the
// memo says "could not be checked" — it never fabricates, never guesses
// units, and never turns missing data into a safety claim or risk points.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  classifyAuthority,
  parseContract,
  parseInfo,
  parseMarketChart,
  parsePools,
  parseTopHolders,
  parseWalletBalances,
} from "../src/parse.js";
import { scoreRisk } from "../src/risk.js";
import { renderDiligenceMemo, renderMoveMemo, renderWalletMemo } from "../src/memo.js";
import { collectDiligence } from "../src/cli.js";
import { CgClient } from "../src/coingecko.js";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const load = (f) => JSON.parse(readFileSync(join(FIX, f), "utf8"));
const ADDR = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

const nestedHolders = (entries) => ({ data: { attributes: { holders: entries } } });
const pct = (v, extra = {}) => ({ percentage: String(v), ...extra });

// --- Fix 1: incomplete concentration data is rejected -----------------------

test("partial holder list (5 entries) is rejected, not summed as top-10", () => {
  assert.equal(parseTopHolders(nestedHolders(Array.from({ length: 5 }, () => pct(6)))), null);
});

test("holder list with one unusable entry among ten is rejected", () => {
  const entries = Array.from({ length: 10 }, () => pct(4));
  entries[3] = { percentage: " " };
  assert.equal(parseTopHolders(nestedHolders(entries)), null);
});

test("complete holder list parses with labels and LP flag", () => {
  const entries = Array.from({ length: 10 }, (_, i) => pct(4, i === 0 ? { label: "LP", address: ADDR, rank: 1 } : {}));
  const r = parseTopHolders(nestedHolders(entries));
  assert.equal(r.counted, 10);
  assert.ok(Math.abs(r.top10Share - 0.4) < 1e-12);
  assert.equal(r.includesLp, true);
  assert.equal(r.holders[0].label, "LP");
  assert.equal(r.holders[0].address, ADDR);
});

test("percentage units: percentage 0.5 means 0.5 percent, share 0.05 means 5 percent", () => {
  const byPct = parseTopHolders(nestedHolders(Array.from({ length: 10 }, () => ({ percentage: 0.5 }))));
  assert.ok(Math.abs(byPct.top10Share - 0.05) < 1e-12);
  const byShare = parseTopHolders({ data: Array.from({ length: 10 }, () => ({ attributes: { share: 0.05 } })) });
  assert.ok(Math.abs(byShare.top10Share - 0.5) < 1e-12);
});

test("inconsistent holder data (shares summing over 100%) is rejected", () => {
  assert.equal(parseTopHolders(nestedHolders(Array.from({ length: 10 }, () => pct(50)))), null);
});

test("concentration boundaries: exactly 30% scores 0, exactly 50% scores +10", () => {
  const at30 = parseTopHolders(nestedHolders(Array.from({ length: 10 }, () => pct(3))));
  assert.equal(at30.top10Share, 0.3);
  assert.equal(scoreRisk({ top10Share: at30.top10Share }).score, 0);
  const at50 = parseTopHolders(nestedHolders(Array.from({ length: 10 }, () => pct(5))));
  assert.equal(at50.top10Share, 0.5);
  assert.equal(scoreRisk({ top10Share: at50.top10Share }).score, 10);
  const over50 = parseTopHolders(nestedHolders(Array.from({ length: 10 }, () => pct("5.01"))));
  assert.equal(scoreRisk({ top10Share: over50.top10Share }).score, 20);
});

test("concentration boundaries stay exact when holder percentages differ", () => {
  const cases = [
    [[29.91, ...Array(9).fill(0.01)], 0.3, 0],
    [[29.92, ...Array(9).fill(0.01)], 0.3001, 10],
    [[49.99, 0.01, ...Array(8).fill(0)], 0.5, 10],
    [[49.92, ...Array(9).fill(0.01)], 0.5001, 20],
  ];
  for (const [percentages, share, score] of cases) {
    const { top10Share } = parseTopHolders(nestedHolders(percentages.map((value) => pct(value))));
    assert.equal(top10Share, share);
    assert.equal(scoreRisk({ top10Share }).score, score);
  }
});

test("info holder distribution preserves four decimal places at the concentration boundary", () => {
  const info = parseInfo({ data: { attributes: { holders: { distribution_percentage: { top_10: "30.0000" } } } } });
  assert.equal(info.holdersTop10Share, 0.3);
  assert.equal(scoreRisk({ top10Share: info.holdersTop10Share }).score, 0);
});

// --- Fix 2: three-state authority handling ----------------------------------

test("classifyAuthority: unknown inputs never become renounced or live", () => {
  for (const v of [undefined, null, "", "  ", "TBD", "unknown", "pending", 123, {}, [], "0OIl-not-base58", "abc"]) {
    assert.equal(classifyAuthority(v).state, "unknown", `value ${JSON.stringify(v)}`);
  }
});

test("classifyAuthority: explicit renounced and live forms", () => {
  for (const v of ["no", "NO", "none", "renounced", "Renounced", "false", false]) {
    assert.equal(classifyAuthority(v).state, "renounced", `value ${JSON.stringify(v)}`);
  }
  for (const v of ["yes", "true", true]) {
    assert.equal(classifyAuthority(v).state, "live", `value ${JSON.stringify(v)}`);
  }
  const byAddr = classifyAuthority(`  ${ADDR}  `);
  assert.equal(byAddr.state, "live");
  assert.equal(byAddr.address, ADDR);
});

test("unknown authority scores no points and is reported unavailable", () => {
  const r = scoreRisk({ mintAuthority: "TBD", freezeAuthority: "" });
  assert.equal(r.score, 0);
  assert.match(r.unavailable.join(" "), /mint authority/);
  assert.match(r.unavailable.join(" "), /freeze authority/);
});

test("renounced authority scores no points and is not unavailable", () => {
  const r = scoreRisk({ mintAuthority: "no", freezeAuthority: ADDR });
  assert.equal(r.score, 20);
  assert.doesNotMatch(r.unavailable.join(" "), /mint authority/);
});

// --- Fix 3: no fabricated financial values ----------------------------------

test("missing market cap is not filled from market_cap_change_24h", () => {
  const c = parseContract({ market_data: { market_cap_change_24h: 123456789, current_price: { usd: 10 } } });
  assert.equal(c.marketCapUsd, null);
  const ok = parseContract({ market_data: { market_cap: { usd: 5 }, market_cap_change_24h: 9 } });
  assert.equal(ok.marketCapUsd, 5);
});

test("gt_score_details sub-scores are not read as gt_score or holders", () => {
  const info = parseInfo({ data: { attributes: { gt_score_details: { holders: 87.5 } } } });
  assert.equal(info.gtScore, null);
  assert.equal(info.holders, null);
});

test("null and boolean chart prices are skipped, never zeroed", () => {
  const h = parseMarketChart({ prices: [[3000, 110], [1000, 100], [2000, null], [4000, true], [5000, "abc"]] });
  assert.deepEqual(h.points, [[1000, 100], [3000, 110]]);
  assert.equal(parseMarketChart({ prices: [[1000, null]] }), null);
});

test("unrecognized wallet response shape yields null, not numbers", () => {
  assert.equal(parseWalletBalances({ data: { attributes: { something: 1 } } }), null);
  assert.equal(parseWalletBalances({ data: [{ attributes: { name: "X" } }] }), null);
  assert.equal(parseWalletBalances(null), null);
  assert.deepEqual(parseWalletBalances({ data: [] }), { holdings: [] });
  const ok = parseWalletBalances({ data: [{ attributes: { name: "SOL", symbol: "SOL", value_usd: "12.5", price_change_percentage_24h: 3 } }] });
  assert.equal(ok.holdings[0].valueUsd, 12.5);
  assert.equal(ok.holdings[0].change24h, 3);
});

test("malformed optional responses never throw", () => {
  for (const bad of [null, undefined, 42, "x", [], { data: 42 }, { data: { attributes: "no" } }]) {
    assert.doesNotThrow(() => parseInfo(bad));
    assert.doesNotThrow(() => parsePools(bad));
    assert.doesNotThrow(() => parseTopHolders(bad));
    assert.doesNotThrow(() => parseMarketChart(bad));
    assert.doesNotThrow(() => parseContract(bad));
    assert.doesNotThrow(() => parseWalletBalances(bad));
  }
  assert.equal(parseTopHolders({ data: 42 }), null);
  assert.equal(parseMarketChart({ prices: "no" }), null);
});

// --- Fix 6: largest pool reserve --------------------------------------------

test("pools sort by reserve descending; top pool is the largest", () => {
  const { top } = parsePools({
    data: { relationships: { top_pools: { data: [{ id: "a" }, { id: "b" }] } } },
    included: [
      { id: "a", type: "pool", attributes: { name: "Small", address: "PoolA1111111111111111111111111111111111111", reserve_in_usd: "8000", volume_usd: { h24: "10" } } },
      { id: "b", type: "pool", attributes: { name: "Big", address: "PoolB2222222222222222222222222222222222222", reserve_in_usd: "250000", volume_usd: { h24: "20" } } },
    ],
  });
  assert.equal(top[0].liquidityUsd, 250000);
  assert.equal(top[1].liquidityUsd, 8000);
  assert.equal(scoreRisk({ liquidityUsd: top[0].liquidityUsd }).score, 0);
});

// --- Fixes 1+5: /info fallback with correct citation (end to end) -----------

function fakeClient(routes, apiKey = "test-key") {
  const fetchImpl = async (url) => {
    const path = new URL(url).pathname.replace("/api/v3", "");
    const body = routes[path];
    if (body === undefined) return { ok: false, status: 404, text: async () => "", json: async () => ({}) };
    return { ok: true, status: 200, text: async () => "", json: async () => body };
  };
  return new CgClient({ apiKey, fetchImpl });
}

const MINT = "So11111111111111111111111111111111111111112";
function baseRoutes() {
  return {
    [`/coins/solana/contract/${MINT}`]: load("contract-wsol.json"),
    "/coins/wrapped-solana/market_chart": load("market-chart-wsol.json"),
    [`/onchain/networks/solana/tokens/${MINT}/info`]: load("info-wsol.json"),
    [`/onchain/networks/solana/tokens/${MINT}`]: load("token-top-pools-wsol.json"),
    [`/onchain/networks/solana/tokens/${MINT}/top_holders`]: load("top-holders-wsol.json"),
    "/news": { data: [] },
    "/insights": { data: [] },
  };
}

function sharpMoveRoutes() {
  const routes = baseRoutes();
  routes[`/coins/solana/contract/${MINT}`].market_data.price_change_percentage_24h = 25;
  return routes;
}

test("failed news is cited as unchecked in both memos", async () => {
  const routes = sharpMoveRoutes();
  delete routes["/news"];
  delete routes["/insights"];
  const d = await collectDiligence(fakeClient(routes), MINT);
  assert.equal(d.insights.callId, "c7");
  for (const render of [renderDiligenceMemo, renderMoveMemo]) {
    const md = render(d);
    assert.match(md, /headlines could not be checked \[c6\]/);
    assert.doesNotMatch(md, /no linked headlines|news not available/);
    assert.match(md, /c6: GET \/news[^\n]*HTTP 404/);
  }
});

test("successful empty news is cited as no linked headlines in both memos", async () => {
  const d = await collectDiligence(fakeClient(sharpMoveRoutes()), MINT);
  assert.match(renderMoveMemo(d), /\*\*News:\*\* no linked headlines found \[c6\]\./);
  assert.match(renderDiligenceMemo(d), /## News — no linked headlines found \[c6\]/);
});

test("keyless news shows the Analyst key requirement in both memos", async () => {
  const d = await collectDiligence(fakeClient(sharpMoveRoutes(), ""), MINT);
  for (const render of [renderDiligenceMemo, renderMoveMemo]) {
    const md = render(d);
    assert.match(md, /headlines could not be checked — needs the Analyst key\.?\n/);
    assert.doesNotMatch(md, /no linked headlines|GET \/news/);
  }
});

test("flat move memo cites the headline count and lists the headlines", () => {
  const md = renderMoveMemo(memoBase());
  assert.match(md, /^No sharp move in the last 24 hours \(under 5%\)\. Nothing to explain — the token is roughly flat\.\n\n- \*\*News:\*\* 1 recent headline\(s\) mention this token \(see below\)\. \[c6\]$/m);
  assert.match(md, /^## Headlines \[c6\]$/m);
  assert.match(md, /\[SOL news\]/);
  assert.doesNotMatch(md, /Possible drivers/);
});

test("flat move memo cites a successful empty news check", () => {
  const md = renderMoveMemo(memoBase({ news: { items: [], callId: "c6" } }));
  assert.match(md, /^- \*\*News:\*\* no linked headlines found \[c6\]\.$/m);
});

test("flat move memo cites a failed news check as unchecked", () => {
  const d = memoBase({ news: { unavailable: "HTTP 404", callId: "c6" } });
  d.calls.find((call) => call.id === "c6").status = 404;
  const md = renderMoveMemo(d);
  assert.match(md, /^- \*\*News:\*\* headlines could not be checked \[c6\]\.$/m);
  assert.doesNotMatch(md, /no linked headlines/);
});

test("flat move memo reports the Analyst key requirement without a news citation", () => {
  const d = memoBase({ news: { unavailable: "needs the Analyst key" } });
  d.calls = d.calls.filter((call) => call.id !== "c6");
  const md = renderMoveMemo(d);
  assert.match(md, /^- \*\*News:\*\* headlines could not be checked — needs the Analyst key\.$/m);
  assert.doesNotMatch(md, /\[c6\]|GET \/news/);
});

test("partial top_holders falls back to /info distribution and cites the info call", async () => {
  const routes = baseRoutes();
  routes[`/onchain/networks/solana/tokens/${MINT}/top_holders`] = nestedHolders([pct(6), pct(6), pct(6)]);
  const d = await collectDiligence(fakeClient(routes), MINT, { verifyOnchain: false, rpcUrl: "" });
  assert.equal(d.holders.top10Share, 0.595934);
  assert.equal(d.holders.callId, d.info.callId);
  const md = renderDiligenceMemo(d);
  assert.match(md, /Top 10 addresses hold 59\.6% of supply[^\n]*\[c3\]/);
});

test("partial top_holders without /info fallback reports concentration unavailable", async () => {
  const routes = baseRoutes();
  routes[`/onchain/networks/solana/tokens/${MINT}/top_holders`] = nestedHolders([pct(6), pct(6)]);
  const info = load("info-wsol.json");
  delete info.data.attributes.holders.distribution_percentage;
  routes[`/onchain/networks/solana/tokens/${MINT}/info`] = info;
  const d = await collectDiligence(fakeClient(routes), MINT, { verifyOnchain: false, rpcUrl: "" });
  assert.equal(d.holders.top10Share, undefined);
  assert.match(d.risk.unavailable.join(" "), /holder concentration/);
});

// --- Fixes 5+7: memo attribution and polish ---------------------------------

function memoBase(over = {}) {
  return {
    token: { address: MINT, name: "Wrapped SOL", symbol: "wsol" },
    price: { usd: 58.03, change24h: 1.15, volume24h: 207_575_559, marketCapUsd: 813_346_195, callId: "c1" },
    info: {
      gtScore: 89.6103896103896, holders: 3_924_164,
      mintAuthority: { state: "renounced", address: null },
      freezeAuthority: { state: "renounced", address: null },
      callId: "c3",
    },
    pools: {
      top: [
        { address: "HWwd82pM111111111111111111111111111111111", name: "MONERO / SOL", liquidityUsd: 1_848_204_896.8, volume24h: 4_222_114.87 },
        { address: "7Bqxw8DR111111111111111111111111111111111", name: "MONERO / SOL", liquidityUsd: 1_697_576_622.64, volume24h: 6_269_359.07 },
      ],
      callId: "c4",
    },
    holders: {
      top10Share: 0.595934, counted: 10, includesLp: true,
      holders: [
        { rank: 1, address: "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1", label: "LP", percentage: 30.0895 },
        { rank: 2, address: ADDR, label: null, percentage: 12.5 },
      ],
      callId: "c5",
    },
    history: { points: [[1796115600000, 73.2], [1796202000000, 70.0], [1796288400000, 71.0]], callId: "c2" },
    news: { items: [{ title: "SOL news", url: "https://example.com/a", publishedAt: "2026-12-12" }], callId: "c6" },
    insights: null,
    onchain: { verified: true, supply: 500_000_000, decimals: 9, rpc: "api.mainnet-beta.solana.com", method: "getTokenSupply" },
    rpcCall: { id: "r1", method: "POST", path: `getTokenSupply ${MINT} via api.mainnet-beta.solana.com`, status: 200, ms: 42 },
    risk: scoreRisk({
      mintAuthority: { state: "renounced", address: null },
      freezeAuthority: { state: "renounced", address: null },
      top10Share: 0.595934, top10IncludesLp: true,
      liquidityUsd: 1_848_204_896.8, gtScore: 89.6103896103896, change24h: 1.15,
    }),
    calls: [
      { id: "c1", method: "GET", path: "/coins/solana/contract/x", status: 200, ms: 10 },
      { id: "c2", method: "GET", path: "/coins/wrapped-solana/market_chart", status: 200, ms: 10 },
      { id: "c3", method: "GET", path: "/onchain/networks/solana/tokens/x/info", status: 200, ms: 10 },
      { id: "c4", method: "GET", path: "/onchain/networks/solana/tokens/x", status: 200, ms: 10 },
      { id: "c5", method: "GET", path: "/onchain/networks/solana/tokens/x/top_holders", status: 200, ms: 10 },
      { id: "c6", method: "GET", path: "/news", status: 200, ms: 10 },
    ],
    generatedAt: "2026-12-12T12:00:00.000Z",
    ...over,
  };
}

test("memo: findings cite their source call; GT score rounded; LP context present", () => {
  const md = renderDiligenceMemo(memoBase());
  assert.match(md, /- \*\*\+20\*\* — Top 10 addresses hold 59\.6% of supply[^\n]*\[c5\]/);
  assert.match(md, /liquidity-pool addresses/);
  assert.match(md, /GT score: 89\.61 \[c3\]/);
  assert.doesNotMatch(md, /89\.6103896103896/);
  assert.match(md, /Mint authority: renounced \[c3\]/);
});

test("memo: pool lines carry shortened addresses so same-named pools differ", () => {
  const md = renderDiligenceMemo(memoBase());
  assert.match(md, /MONERO \/ SOL \(HWwd82pM…\)/);
  assert.match(md, /MONERO \/ SOL \(7Bqxw8DR…\)/);
  assert.match(md, /Top-pool liquidity: \$1,848,204,896\.8 \[c4\]/);
});

test("memo: holders section lists labels; RPC line names method and host", () => {
  const md = renderDiligenceMemo(memoBase());
  assert.match(md, /#1 `5Q544fKr…` \(LP\) — 30\.1%/);
  assert.match(md, /getTokenSupply/);
  assert.match(md, /api\.mainnet-beta\.solana\.com/);
  assert.match(md, /\[r1\]/);
  assert.match(md, /- r1: POST getTokenSupply/);
});

test("memo: unknown authority reads as could-not-be-checked, never renounced", () => {
  const d = memoBase();
  d.info = { ...d.info, mintAuthority: { state: "unknown", address: null } };
  const md = renderDiligenceMemo(d);
  assert.match(md, /Mint authority: could not be checked/);
  assert.doesNotMatch(md, /Mint authority: renounced/);
});

test("move memo: largest consecutive-day change with date and citation, no speculation", () => {
  const d = memoBase({ price: { usd: 71, change24h: -18, volume24h: 1, marketCapUsd: 1, callId: "c1" } });
  const md = renderMoveMemo(d);
  assert.match(md, /largest observed consecutive-day change was -4\.37% on 2026-12-02 \[c2\]/);
  assert.doesNotMatch(md, /spread over several days/);
  assert.doesNotMatch(md, /concentrated in one day/);
  assert.match(md, /\*\*News:\*\*[^\n]*\[c6\]/);
  assert.match(md, /\*\*Pool activity:\*\*[^\n]*\[c4\]/);
});

test("move memo: non-consecutive closes are reported honestly", () => {
  const d = memoBase({
    price: { usd: 59.28, change24h: -18, volume24h: 1, marketCapUsd: 1, callId: "c1" },
    history: { ...parseMarketChart(load("market-chart-wsol.json")), callId: "c2" },
  });
  const md = renderMoveMemo(d);
  assert.match(md, /not consecutive/);
  assert.doesNotMatch(md, /single-day move/);
});

test("wallet memo: empty holdings and unrecognized responses read differently", () => {
  const empty = renderWalletMemo({
    wallet: { address: "abc", holdings: [], callId: "c1" },
    calls: [{ id: "c1", method: "GET", path: "/onchain/wallets/x/balances", status: 200, ms: 5 }],
    generatedAt: "2026-12-12T12:00:00.000Z",
  });
  assert.match(empty, /no holdings at or above \$1/);
  assert.doesNotMatch(empty, /total value \$0/);
  const bad = renderWalletMemo({
    wallet: { address: "abc", holdings: null, unavailable: "unrecognized wallet response — could not be checked" },
    calls: [],
    generatedAt: "2026-12-12T12:00:00.000Z",
  });
  assert.match(bad, /could not be checked/);
});
