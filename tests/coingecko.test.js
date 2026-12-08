// Sentinel — CoinGecko client tests (mocked fetch, no network).
import test from "node:test";
import assert from "node:assert/strict";
import { CgClient, CgError, PUBLIC_BASE, PRO_BASE } from "../src/coingecko.js";

function mockFetch(handler) {
  return async (url, opts) => handler(url, opts);
}

function okJson(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
}

test("no key -> public base, no auth header", async () => {
  let seenUrl = "";
  let seenHeaders = {};
  const c = new CgClient({ fetchImpl: mockFetch(async (url, opts) => {
    seenUrl = url; seenHeaders = opts.headers; return okJson({ data: {} });
  }) });
  assert.equal(c.baseUrl, PUBLIC_BASE);
  await c.get("/ping");
  assert.match(seenUrl, /^https:\/\/api\.coingecko\.com\/api\/v3\/ping$/);
  assert.equal(seenHeaders["x-cg-pro-api-key"], undefined);
});

test("key set -> pro base + auth header, key never in the call log", async () => {
  let seenUrl = "";
  let seenHeaders = {};
  const c = new CgClient({
    apiKey: "SECRET-KEY-123",
    fetchImpl: mockFetch(async (url, opts) => {
      seenUrl = url; seenHeaders = opts.headers; return okJson({ data: {} });
    }),
  });
  assert.equal(c.baseUrl, PRO_BASE);
  await c.get("/ping");
  assert.match(seenUrl, /^https:\/\/pro-api\.coingecko\.com\/api\/v3\/ping$/);
  assert.equal(seenHeaders["x-cg-pro-api-key"], "SECRET-KEY-123");
  assert.doesNotMatch(JSON.stringify(c.calls), /SECRET-KEY-123/);
});

test("call log ids increment and record path + status + ms", async () => {
  const c = new CgClient({ fetchImpl: mockFetch(async () => okJson({ data: {} })) });
  await c.get("/ping");
  await c.get("/global");
  assert.equal(c.calls.length, 2);
  assert.equal(c.calls[0].id, "c1");
  assert.equal(c.calls[1].id, "c2");
  assert.equal(c.calls[0].status, 200);
  assert.equal(typeof c.calls[0].ms, "number");
});

test("required endpoint throws CgError on 403; optional returns null data", async () => {
  const c = new CgClient({ fetchImpl: mockFetch(async () => okJson({ error: "forbidden" }, 403)) });
  await assert.rejects(() => c.get("/news"), (e) => e instanceof CgError && e.status === 403);
  const { data, call } = await c.get("/news", {}, { optional: true });
  assert.equal(data, null);
  assert.equal(call.status, 403);
});

test("network failure on a required call throws a plain Error", async () => {
  const c = new CgClient({ fetchImpl: mockFetch(async () => { throw new Error("boom"); }) });
  await assert.rejects(() => c.get("/ping"), /Network error calling CoinGecko/);
});

test("explicit baseUrl overrides the key-based default", async () => {
  const c = new CgClient({ apiKey: "k", baseUrl: "https://example.test/v3", fetchImpl: mockFetch(async () => okJson({})) });
  assert.equal(c.baseUrl, "https://example.test/v3");
  assert.equal(c.plan, "pro (Analyst)");
});
