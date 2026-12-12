// Sentinel — parser tests against REAL CoinGecko responses captured live.
// See each file's _fixture_note for capture details.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseContract, parseMarketChart, parseInfo, parsePools, parseTopHolders } from "../src/parse.js";
import { scoreRisk } from "../src/risk.js";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

test("parseContract reads the real wrapped-SOL record", () => {
  const raw = JSON.parse(readFileSync(join(FIX, "contract-wsol.json"), "utf8"));
  const c = parseContract(raw);
  assert.equal(c.id, "wrapped-solana");
  assert.equal(c.name, "Wrapped SOL");
  assert.equal(c.symbol, "wsol");
  assert.ok(typeof c.priceUsd === "number" && c.priceUsd > 0);
  assert.ok(typeof c.change24h === "number");
  assert.ok(typeof c.volume24h === "number" && c.volume24h > 0);
  assert.ok(typeof c.marketCapUsd === "number" && c.marketCapUsd > 0);
  assert.ok(c.categories.includes("Solana Ecosystem"));
});

test("parseMarketChart reads the real 7-day chart", () => {
  const raw = JSON.parse(readFileSync(join(FIX, "market-chart-wsol.json"), "utf8"));
  const h = parseMarketChart(raw);
  assert.ok(h);
  assert.equal(h.points.length, 6);
  for (const [ts, p] of h.points) {
    assert.ok(ts > 1_700_000_000_000 && p > 0);
  }
  // Points are time-ordered.
  assert.ok(h.points[0][0] < h.points[h.points.length - 1][0]);
});

test("parseInfo reads the wrapped-SOL holder stats and authority flags", () => {
  const raw = JSON.parse(readFileSync(join(FIX, "info-wsol.json"), "utf8"));
  const info = parseInfo(raw);
  assert.equal(info.holders, 3_924_138);
  assert.ok(Math.abs(info.gtScore - 89.61) < 0.001);
  assert.equal(info.mintAuthority.state, "renounced");
  assert.equal(info.freezeAuthority.state, "renounced");
  assert.ok(Math.abs(info.holdersTop10Share - 0.595934) < 1e-9);
});

test("parsePools sorts included pools by reserve descending", () => {
  const raw = JSON.parse(readFileSync(join(FIX, "token-top-pools-wsol.json"), "utf8"));
  raw.included.reverse();
  const { top } = parsePools(raw);
  assert.equal(top.length, 3);
  // Largest reserve first, regardless of included/relationship order.
  assert.ok(Math.abs(top[0].liquidityUsd - 1_848_204_896.7994) < 0.0001);
  assert.ok(Math.abs(top[1].liquidityUsd - 1_697_576_622.6438) < 0.0001);
  assert.ok(Math.abs(top[2].liquidityUsd - 918_359_163.4763) < 0.0001);
  assert.equal(top[0].name, "MONERO / SOL");
  assert.ok(top[0].address.startsWith("HWwd82pM"));
});

test("parseTopHolders sums the first ten wrapped-SOL holder percentages", () => {
  const raw = JSON.parse(readFileSync(join(FIX, "top-holders-wsol.json"), "utf8"));
  const holders = parseTopHolders(raw);
  const expected = raw.data.attributes.holders
    .slice(0, 10)
    .reduce((sum, holder) => sum + Number(holder.percentage), 0) / 100;
  assert.equal(holders.counted, 10);
  assert.ok(Math.abs(holders.top10Share - expected) < 1e-9);
  assert.equal(holders.includesLp, true);
  // A partial list is incomplete data, not a top-10 share.
  assert.equal(parseTopHolders({ data: { attributes: { holders: [
    { percentage: "0.5" }, { percentage: " " }, { percentage: 1 },
  ] } } }), null);
});

test("authority flags affect risk only when they report a live authority", () => {
  const live = parseInfo({ data: { attributes: { mint_authority: "yes" } } });
  assert.equal(live.mintAuthority.state, "live");
  assert.equal(scoreRisk(live).score, 30);

  const renounced = parseInfo({ data: { attributes: { mint_authority: "no" } } });
  assert.equal(renounced.mintAuthority.state, "renounced");
  assert.equal(scoreRisk(renounced).score, 0);
  assert.equal(scoreRisk({ mintAuthority: "NO", freezeAuthority: "Renounced" }).score, 0);
});

test("missing holder and pool data stays unavailable", () => {
  assert.equal(parseTopHolders({ data: { attributes: { holders: [] } } }), null);
  assert.equal(parseInfo({ gt_score_details: { holders: 87.5 } }).holders, null);
  assert.deepEqual(parsePools({ data: { attributes: {} }, included: [] }), { top: [] });
  assert.deepEqual(parsePools({ data: { attributes: { total_reserve_in_usd: "100000" } } }), { top: [] });
});

test("legacy flat counts and holder and pool arrays still parse", () => {
  assert.equal(parseInfo({ holders: "42" }).holders, 42);
  assert.equal(parseInfo({ holders: { count: "42" } }).holders, 42);
  // Legacy `share` entries are fractions; a complete list of ten is required.
  const legacy = parseTopHolders({ data: Array.from({ length: 10 }, () => ({ attributes: { share: 0.05 } })) });
  assert.equal(legacy.counted, 10);
  assert.ok(Math.abs(legacy.top10Share - 0.5) < 1e-12);
  assert.equal(parseTopHolders({ data: [{ attributes: { share: 0.5 } }] }), null);
  assert.deepEqual(parsePools({ top_pools: [{ name: "Legacy pool", liquidity: "100", volume: "10" }] }), {
    top: [{ address: null, name: "Legacy pool", liquidityUsd: 100, volume24h: 10 }],
  });
});
