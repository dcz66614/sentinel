// Sentinel — Solana RPC supply parsing + verification honesty tests.
//
// Regression (2026-12-12): the wSOL memo printed "token supply 0". The
// public RPC returns amount "0" / uiAmount 0.0 for the wrapped-SOL native
// mint (its mint-account supply reads 0 by design), and the memo presented
// that as a verified supply next to an $813M market cap. Supply must be
// parsed exactly from amount+decimals, cited as an [r1] source, and a
// zero that contradicts market data must read as unverifiable — never as
// a verified 0.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseTokenSupply, verifyTokenSupply } from "../src/solana.js";
import { collectDiligence } from "../src/cli.js";
import { CgClient } from "../src/coingecko.js";
import { renderDiligenceMemo } from "../src/memo.js";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const load = (f) => JSON.parse(readFileSync(join(FIX, f), "utf8"));
const WSOL = "So11111111111111111111111111111111111111112";

test("parseTokenSupply derives supply exactly from amount + decimals", () => {
  assert.deepEqual(
    parseTokenSupply({ amount: "14000000000000000", decimals: 9, uiAmount: 14000000.0, uiAmountString: "14000000" }),
    { supply: 14000000, supplyExact: "14000000", decimals: 9 },
  );
  assert.deepEqual(parseTokenSupply({ amount: "1500000000", decimals: 9 }), { supply: 1.5, supplyExact: "1.5", decimals: 9 });
  assert.deepEqual(parseTokenSupply({ amount: "0", decimals: 9, uiAmount: 0.0, uiAmountString: "0" }), { supply: 0, supplyExact: "0", decimals: 9 });
});

test("parseTokenSupply preserves integers and all fractional digits of large supplies", () => {
  assert.equal(parseTokenSupply({ amount: "21000000000000000", decimals: 6 }).supplyExact, "21000000000");
  assert.equal(parseTokenSupply({ amount: "123456789012345678", decimals: 9 }).supplyExact, "123456789.012345678");
});

test("parseTokenSupply survives uiAmount null / uiAmount 0 misreads", () => {
  // uiAmount is null for some large supplies; amount is authoritative.
  assert.deepEqual(
    parseTokenSupply({ amount: "14000000000000000", decimals: 9, uiAmount: null, uiAmountString: "14000000" }),
    { supply: 14000000, supplyExact: "14000000", decimals: 9 },
  );
  // uiAmount 0 with a nonzero amount is a misread, not a zero supply.
  assert.deepEqual(
    parseTokenSupply({ amount: "2500000000", decimals: 9, uiAmount: 0.0 }),
    { supply: 2.5, supplyExact: "2.5", decimals: 9 },
  );
});

test("parseTokenSupply rejects missing or malformed values", () => {
  assert.equal(parseTokenSupply(null), null);
  assert.equal(parseTokenSupply({}), null);
  assert.equal(parseTokenSupply({ decimals: 9 }), null);
  assert.equal(parseTokenSupply({ amount: "abc", decimals: 9 }), null);
  assert.equal(parseTokenSupply({ amount: "100", decimals: "9" }), null);
  assert.equal(parseTokenSupply({ amount: "-5", decimals: 9 }), null);
});

function rpcStub(body, { ok = true, status = 200 } = {}) {
  return async () => ({ ok, status, json: async () => body });
}

test("verifyTokenSupply parses the real getTokenSupply shape and records the call", async () => {
  const r = await verifyTokenSupply("https://api.mainnet-beta.solana.com", WSOL,
    rpcStub({ jsonrpc: "2.0", result: { value: { amount: "0", decimals: 9, uiAmount: 0.0, uiAmountString: "0" } } }));
  assert.equal(r.verified, true);
  assert.equal(r.supply, 0);
  assert.equal(r.decimals, 9);
  assert.equal(r.status, 200);
  assert.equal(typeof r.ms, "number");
});

test("verifyTokenSupply reports RPC errors as unverified, never as supply 0", async () => {
  const errBody = await verifyTokenSupply("https://rpc.example", WSOL,
    rpcStub({ jsonrpc: "2.0", error: { message: "Invalid param" } }));
  assert.equal(errBody.verified, false);
  assert.equal(errBody.supply, undefined);
  const httpErr = await verifyTokenSupply("https://rpc.example", WSOL,
    rpcStub({}, { ok: false, status: 429 }));
  assert.equal(httpErr.verified, false);
  assert.equal(httpErr.status, 429);
});

function fakeClient(routes) {
  const fetchImpl = async (url) => {
    const path = new URL(url).pathname.replace("/api/v3", "");
    const body = routes[path];
    if (body === undefined) return { ok: false, status: 404, text: async () => "", json: async () => ({}) };
    return { ok: true, status: 200, text: async () => "", json: async () => body };
  };
  return new CgClient({ apiKey: "test-key", fetchImpl });
}

function baseRoutes() {
  return {
    [`/coins/solana/contract/${WSOL}`]: load("contract-wsol.json"),
    "/coins/wrapped-solana/market_chart": load("market-chart-wsol.json"),
    [`/onchain/networks/solana/tokens/${WSOL}/info`]: load("info-wsol.json"),
    [`/onchain/networks/solana/tokens/${WSOL}`]: load("token-top-pools-wsol.json"),
    [`/onchain/networks/solana/tokens/${WSOL}/top_holders`]: load("top-holders-wsol.json"),
    "/news": { data: [] },
    "/insights": { data: [] },
  };
}

test("wSOL native-mint zero supply is a discrepancy note, never a verified 0", async () => {
  const d = await collectDiligence(fakeClient(baseRoutes()), WSOL, {
    verifyOnchain: true,
    rpcUrl: "https://api.mainnet-beta.solana.com",
    rpcFetchImpl: rpcStub({ jsonrpc: "2.0", result: { value: { amount: "0", decimals: 9, uiAmount: 0.0, uiAmountString: "0" } } }),
  });
  assert.equal(d.onchain.verified, false);
  assert.equal(d.onchain.discrepancy, true);
  assert.equal(d.onchain.nativeMint, true);
  assert.ok(d.onchain.impliedSupply > 1_000_000);
  const md = renderDiligenceMemo(d);
  assert.doesNotMatch(md, /token supply 0/);
  assert.match(md, /native mint/);
  assert.match(md, /\[r1\]/);
  assert.match(md, /- r1: POST getTokenSupply/);
});

test("nonzero RPC supply verifies and cites [r1]", async () => {
  const d = await collectDiligence(fakeClient(baseRoutes()), WSOL, {
    verifyOnchain: true,
    rpcUrl: "https://api.mainnet-beta.solana.com",
    rpcFetchImpl: rpcStub({ jsonrpc: "2.0", result: { value: { amount: "14000000000000000", decimals: 9, uiAmount: 14000000.0, uiAmountString: "14000000" } } }),
  });
  assert.equal(d.onchain.verified, true);
  assert.equal(d.onchain.supply, 14000000);
  const md = renderDiligenceMemo(d);
  assert.match(md, /token supply 14,000,000 \(decimals 9\) via Solana RPC getTokenSupply \(api\.mainnet-beta\.solana\.com\) \[r1\]/);
  assert.match(md, /- r1: POST getTokenSupply .* — HTTP 200/);
});

test("zero RPC supply contradicting market data (non-native mint) is unverifiable", async () => {
  const OTHER = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const routes = baseRoutes();
  routes[`/coins/solana/contract/${OTHER}`] = routes[`/coins/solana/contract/${WSOL}`];
  routes[`/onchain/networks/solana/tokens/${OTHER}/info`] = routes[`/onchain/networks/solana/tokens/${WSOL}/info`];
  routes[`/onchain/networks/solana/tokens/${OTHER}`] = routes[`/onchain/networks/solana/tokens/${WSOL}`];
  routes[`/onchain/networks/solana/tokens/${OTHER}/top_holders`] = routes[`/onchain/networks/solana/tokens/${WSOL}/top_holders`];
  const d = await collectDiligence(fakeClient(routes), OTHER, {
    verifyOnchain: true,
    rpcUrl: "https://api.mainnet-beta.solana.com",
    rpcFetchImpl: rpcStub({ jsonrpc: "2.0", result: { value: { amount: "0", decimals: 6, uiAmount: 0.0, uiAmountString: "0" } } }),
  });
  assert.equal(d.onchain.verified, false);
  assert.equal(d.onchain.discrepancy, true);
  assert.equal(d.onchain.nativeMint, false);
  const md = renderDiligenceMemo(d);
  assert.doesNotMatch(md, /token supply 0/);
  assert.match(md, /could not be verified/);
});

test("zero RPC supply with missing market cap is uncorroborated", async () => {
  const routes = baseRoutes();
  delete routes[`/coins/solana/contract/${WSOL}`].market_data.market_cap;
  const d = await collectDiligence(fakeClient(routes), WSOL, {
    verifyOnchain: true,
    rpcFetchImpl: rpcStub({ result: { value: { amount: "0", decimals: 9 } } }),
  });
  assert.equal(d.onchain.verified, false);
  assert.equal(d.onchain.zeroUncorroborated, true);
  const md = renderDiligenceMemo(d);
  assert.doesNotMatch(md, /token supply 0/);
  assert.match(md, /supply of 0 via Solana RPC getTokenSupply .* \[r1\].*could not be verified/);
});

test("large RPC supply keeps all fractional digits in the memo", async () => {
  const d = await collectDiligence(fakeClient(baseRoutes()), WSOL, {
    verifyOnchain: true,
    rpcFetchImpl: rpcStub({ result: { value: { amount: "123456789012345678", decimals: 9 } } }),
  });
  assert.equal(d.onchain.supplyExact, "123456789.012345678");
  assert.match(renderDiligenceMemo(d), /token supply 123,456,789\.012345678 \(decimals 9\).*\[r1\]/);
});

test("zero RPC supply is verified when market data corroborates it", async () => {
  const routes = baseRoutes();
  routes[`/coins/solana/contract/${WSOL}`].market_data.market_cap.usd = 0;
  routes[`/onchain/networks/solana/tokens/${WSOL}/info`].data.attributes.holders.count = 0;
  routes[`/onchain/networks/solana/tokens/${WSOL}`] = { data: { relationships: { top_pools: { data: [] } } } };
  const d = await collectDiligence(fakeClient(routes), WSOL, {
    verifyOnchain: true,
    rpcFetchImpl: rpcStub({ result: { value: { amount: "0", decimals: 9 } } }),
  });
  assert.equal(d.onchain.verified, true);
  assert.match(renderDiligenceMemo(d), /token supply 0 \(decimals 9\).*\[r1\]/);
});
