// Sentinel — parser tests against REAL CoinGecko responses captured live.
// Fixtures in tests/fixtures/ are real API responses from 2026-12-08T08:41Z,
// trimmed only for size (see each file's _fixture_note). Values are real.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseContract, parseMarketChart } from "../src/parse.js";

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
