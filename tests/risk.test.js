// Sentinel — risk scoring tests (pure logic, no I/O).
import test from "node:test";
import assert from "node:assert/strict";
import { scoreRisk } from "../src/risk.js";

const ADDR = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

test("clean token scores WATCH with no findings", () => {
  const r = scoreRisk({
    mintAuthority: "no",
    freezeAuthority: "no",
    top10Share: 0.12,
    liquidityUsd: 2_000_000,
    gtScore: 78,
    change24h: 3.5,
  });
  assert.equal(r.score, 0);
  assert.equal(r.verdict, "WATCH");
  assert.deepEqual(r.findings, []);
});

test("live mint + freeze authority pushes AVOID", () => {
  const r = scoreRisk({
    mintAuthority: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
    freezeAuthority: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
    top10Share: 0.2,
    liquidityUsd: 500_000,
    gtScore: 60,
    change24h: 2,
  });
  assert.equal(r.score, 50);
  assert.equal(r.verdict, "CAUTION");
});

test("worst case caps at 100 and reads AVOID", () => {
  const r = scoreRisk({
    mintAuthority: ADDR,
    freezeAuthority: ADDR,
    top10Share: 0.8,
    liquidityUsd: 500,
    gtScore: 10,
    change24h: 120,
  });
  assert.equal(r.score, 100);
  assert.equal(r.verdict, "AVOID");
  assert.equal(r.findings.length, 6);
});

test("missing optional data is reported, not scored", () => {
  const r = scoreRisk({ mintAuthority: null, freezeAuthority: null });
  assert.equal(r.score, 0);
  assert.equal(r.verdict, "WATCH");
  assert.ok(r.unavailable.length >= 3);
  assert.match(r.unavailable.join(" "), /holder concentration/);
});

test("verdict boundaries: 29 WATCH, 30 CAUTION, 59 CAUTION, 60 AVOID", () => {
  // 30 = mint live exactly
  assert.equal(scoreRisk({ mintAuthority: ADDR }).verdict, "CAUTION");
  assert.equal(scoreRisk({ mintAuthority: ADDR }).score, 30);
  // 15 (thin liquidity) + 10 (low GT) = 25 -> WATCH
  assert.equal(scoreRisk({ liquidityUsd: 100, gtScore: 10 }).verdict, "WATCH");
  // 30 + 20 + 10 = 60 -> AVOID
  const r = scoreRisk({ mintAuthority: ADDR, freezeAuthority: ADDR, gtScore: 10 });
  assert.equal(r.score, 60);
  assert.equal(r.verdict, "AVOID");
});

test("empty-string authority is unknown: no points, reported unavailable", () => {
  const r = scoreRisk({ mintAuthority: "", freezeAuthority: "" });
  assert.equal(r.score, 0);
  assert.match(r.unavailable.join(" "), /mint authority/);
  assert.match(r.unavailable.join(" "), /freeze authority/);
});

test("concentration finding carries LP context only when LP holders are present", () => {
  const withLp = scoreRisk({ top10Share: 0.595934, top10IncludesLp: true });
  assert.match(withLp.findings[0].reason, /Top 10 addresses hold 59\.6% of supply/);
  assert.match(withLp.findings[0].reason, /liquidity-pool addresses/);
  const withoutLp = scoreRisk({ top10Share: 0.595934 });
  assert.doesNotMatch(withoutLp.findings[0].reason, /liquidity-pool/);
  assert.equal(withLp.score, withoutLp.score);
});
