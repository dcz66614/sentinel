// Sentinel — response parsers for CoinGecko API shapes.
//
// CoinGecko response shapes vary between endpoints, so parsing is defensive:
// helpers look for fields by name instead of assuming one nesting. Pure
// functions — unit-tested against real API responses saved in
// tests/fixtures/ (captured live, trimmed only for size; values real).

/** Find the first numeric value in an object whose key matches a pattern. */
export function findNum(obj, patterns) {
  if (!obj || typeof obj !== "object") return null;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "number" && Number.isFinite(v)) {
      const lk = k.toLowerCase();
      if (patterns.some((p) => lk.includes(p))) return v;
    }
    if (typeof v === "string" && v !== "" && !Number.isNaN(Number(v))) {
      const lk = k.toLowerCase();
      if (patterns.some((p) => lk.includes(p))) return Number(v);
    }
  }
  return null;
}

export function findStr(obj, patterns) {
  if (!obj || typeof obj !== "object") return null;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string" && v !== "") {
      const lk = k.toLowerCase();
      if (patterns.some((p) => lk === p || lk.includes(p))) return v;
    }
  }
  return null;
}

/** Unwrap CoinGecko's { data: { attributes: {...} } } / { data: [...] } shapes. */
export function attrs(node) {
  if (!node || typeof node !== "object") return null;
  if (node.attributes && typeof node.attributes === "object") return node.attributes;
  if (node.data && typeof node.data === "object") return attrs(node.data);
  return node;
}

export function attrsList(node) {
  if (!node || typeof node !== "object") return [];
  const d = node.data;
  if (Array.isArray(d)) return d.map((x) => attrs(x)).filter(Boolean);
  if (Array.isArray(node)) return node.map((x) => attrs(x)).filter(Boolean);
  return [];
}

/** Classic coin record from /coins/solana/contract/{mint}. */
export function parseContract(data) {
  const md = data?.market_data || {};
  return {
    id: findStr(data, ["id"]),
    name: findStr(data, ["name"]),
    symbol: findStr(data, ["symbol"]),
    priceUsd: md?.current_price?.usd ?? findNum(md, ["current_price"]),
    change24h: md?.price_change_percentage_24h ?? findNum(md, ["price_change_percentage_24h"]),
    volume24h: md?.total_volume?.usd ?? findNum(md, ["total_volume"]),
    marketCapUsd: md?.market_cap?.usd ?? findNum(md, ["market_cap"]),
    categories: Array.isArray(data?.categories) ? data.categories : [],
  };
}

export function parseMarketChart(data) {
  const prices = Array.isArray(data?.prices) ? data.prices : [];
  const points = prices
    .map(([ts, p]) => [Number(ts), Number(p)])
    .filter(([ts, p]) => Number.isFinite(ts) && Number.isFinite(p));
  return points.length ? { points } : null;
}

export function parseInfo(data) {
  const a = attrs(data);
  return {
    name: findStr(a, ["name"]),
    symbol: findStr(a, ["symbol"]),
    coinId: findStr(a, ["coingecko_coin_id", "coin_id"]),
    gtScore: findNum(a, ["gt_score"]),
    holders: findNum(a, ["holders"]),
    mintAuthority: findStr(a, ["mint_authority"]),
    freezeAuthority: findStr(a, ["freeze_authority"]),
  };
}

export function parsePools(data) {
  const a = attrs(data);
  const pools = Array.isArray(a?.top_pools) ? a.top_pools : [];
  const top = pools.map((p) => {
    const pa = attrs(p) || p;
    return {
      address: findStr(pa, ["address"]) || findStr(p, ["address"]),
      name: findStr(pa, ["name"]),
      liquidityUsd: findNum(pa, ["reserve_in_usd", "liquidity"]),
      volume24h: findNum(pa, ["volume"]),
    };
  });
  return { top };
}

export function parseTopHolders(data) {
  const list = attrsList(data);
  if (!list.length) return null;
  let sum = 0;
  let counted = 0;
  for (const h of list.slice(0, 10)) {
    const pct = findNum(h, ["percentage", "percent", "share"]);
    if (typeof pct === "number") {
      sum += pct > 1 ? pct / 100 : pct;
      counted++;
    }
  }
  if (!counted) return null;
  return { top10Share: sum, counted };
}

export function parseNewsItems(data) {
  const list = attrsList(data);
  return list.map((n) => ({
    title: findStr(n, ["title"]) || "",
    url: findStr(n, ["url"]) || "",
    publishedAt: findStr(n, ["published_at", "created_at"]) || "",
  })).filter((n) => n.title);
}
