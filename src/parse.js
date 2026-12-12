// Sentinel — response parsers for CoinGecko API shapes.
//
// CoinGecko response shapes vary between endpoints, so parsing is defensive:
// helpers unwrap supported response shapes and read exact field names. Pure
// functions — unit-tested against real API responses saved in
// tests/fixtures/ (captured live, trimmed only for size; values real).

/** Find the first numeric value in an object with one of the given keys. */
export function findNum(obj, keys) {
  if (!obj || typeof obj !== "object") return null;
  for (const [k, v] of Object.entries(obj)) {
    if (!keys.some((key) => k.toLowerCase() === key.toLowerCase())) continue;
    const n = numeric(v);
    if (n != null) return n;
  }
  return null;
}

export function findStr(obj, keys) {
  if (!obj || typeof obj !== "object") return null;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string" && v.trim() &&
        keys.some((key) => k.toLowerCase() === key.toLowerCase())) {
      return v;
    }
  }
  return null;
}

/** Unwrap CoinGecko's { data: { attributes: {...} } } / { data: [...] } shapes. */
export function attrs(node) {
  const seen = new Set();
  while (node && typeof node === "object" && !seen.has(node)) {
    if (node.attributes && typeof node.attributes === "object") return node.attributes;
    if (!node.data || typeof node.data !== "object") return node;
    seen.add(node);
    node = node.data;
  }
  return null;
}

export function attrsList(node) {
  return (dataList(node) ?? []).map(attrs).filter(Boolean);
}

/** Classic coin record from /coins/solana/contract/{mint}. */
export function parseContract(data) {
  const md = data?.market_data || {};
  return {
    id: findStr(data, ["id"]),
    name: findStr(data, ["name"]),
    symbol: findStr(data, ["symbol"]),
    priceUsd: numeric(md.current_price?.usd),
    change24h: numeric(md.price_change_percentage_24h),
    volume24h: numeric(md.total_volume?.usd),
    marketCapUsd: numeric(md.market_cap?.usd),
    categories: Array.isArray(data?.categories) ? data.categories : [],
  };
}

export function parseMarketChart(data) {
  const prices = Array.isArray(data?.prices) ? data.prices : [];
  const points = [];
  for (const point of prices) {
    if (!Array.isArray(point)) continue;
    const [ts, rawPrice] = point;
    const price = numeric(rawPrice);
    if (Number.isFinite(ts) && ts > 0 && price != null) points.push([ts, price]);
  }
  points.sort((a, b) => a[0] - b[0]);
  return points.length ? { points } : null;
}

function numeric(value) {
  if (typeof value === "string" && value.trim()) value = Number(value);
  return Number.isFinite(value) ? value : null;
}

// CoinGecko reports holder percentages to four decimal places.
const UNITS_PER_PERCENT = 10_000;
const UNITS_PER_SHARE = 1_000_000;

function percentShare(value) {
  const pct = numeric(value);
  if (pct == null) return null;
  const units = Math.round(pct * UNITS_PER_PERCENT);
  return units >= 0 && units <= UNITS_PER_SHARE ? units / UNITS_PER_SHARE : null;
}

export function classifyAuthority(value) {
  const address = typeof value === "string" ? value.trim() : "";
  const flag = address.toLowerCase();
  if (value === false || ["no", "none", "renounced", "false"].includes(flag)) {
    return { state: "renounced", address: null };
  }
  if (value === true || flag === "yes" || flag === "true") {
    return { state: "live", address: null };
  }
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) {
    return { state: "live", address };
  }
  return { state: "unknown", address: null };
}

export function parseInfo(data) {
  const a = attrs(data);
  return {
    name: findStr(a, ["name"]),
    symbol: findStr(a, ["symbol"]),
    coinId: findStr(a, ["coingecko_coin_id", "coin_id"]),
    gtScore: numeric(a?.gt_score),
    holders: numeric(a?.holders?.count) ?? numeric(a?.holders),
    holdersTop10Share: percentShare(a?.holders?.distribution_percentage?.top_10),
    mintAuthority: classifyAuthority(a?.mint_authority),
    freezeAuthority: classifyAuthority(a?.freeze_authority),
  };
}

export function parsePools(data) {
  const included = Array.isArray(data?.included)
    ? data.included.filter((entry) => entry?.type === "pool")
    : [];
  const refs = data?.data?.relationships?.top_pools?.data;
  const legacyPools = attrs(data)?.top_pools;
  const useLegacy = included.length === 0 && !Array.isArray(refs) && Array.isArray(legacyPools);
  let pools = included;
  if (Array.isArray(refs)) {
    const byId = new Map(included.map((pool) => [pool.id, pool]));
    pools = refs.map((ref) => byId.get(ref?.id)).filter(Boolean);
  } else if (useLegacy) {
    pools = legacyPools;
  }
  const top = pools.map((p) => {
    const pa = attrs(p);
    if (useLegacy) {
      return {
        address: findStr(pa, ["address"]) ?? findStr(p, ["address"]),
        name: findStr(pa, ["name"]),
        liquidityUsd: findNum(pa, ["liquidity"]),
        volume24h: findNum(pa, ["volume"]),
      };
    }
    return {
      address: findStr(pa, ["address"]),
      name: findStr(pa, ["name"]),
      liquidityUsd: numeric(pa?.reserve_in_usd),
      volume24h: numeric(pa?.volume_usd?.h24),
    };
  });
  top.sort((a, b) => {
    if (a.liquidityUsd === b.liquidityUsd) return 0;
    return (b.liquidityUsd ?? -Infinity) - (a.liquidityUsd ?? -Infinity);
  });
  return { top };
}

function holderPercentage(entry) {
  if (!entry || typeof entry !== "object") return null;
  for (const key of ["percentage", "percent", "share"]) {
    if (!Object.hasOwn(entry, key)) continue;
    const value = numeric(entry[key]);
    const max = key === "share" ? 1 : 100;
    if (value == null || value < 0 || value > max) return null;
    return key === "share" ? value * 100 : value;
  }
  return null;
}

export function parseTopHolders(data) {
  const nested = attrs(data)?.holders;
  const isNested = Array.isArray(nested);
  const list = isNested ? nested : dataList(data);
  if (!list || list.length < 10) return null;

  const holders = [];
  let sumUnits = 0;
  for (let index = 0; index < 10; index++) {
    const entry = isNested ? list[index] : attrs(list[index]);
    const percentage = holderPercentage(entry);
    if (percentage == null) return null;
    holders.push({
      rank: numeric(entry.rank) ?? index + 1,
      address: typeof entry.address === "string" && entry.address.trim() ? entry.address : null,
      label: typeof entry.label === "string" && entry.label.trim() ? entry.label : null,
      percentage,
    });
    sumUnits += Math.round(percentage * UNITS_PER_PERCENT);
  }
  if (sumUnits > UNITS_PER_SHARE) return null;
  const includesLp = holders.some(({ label }) =>
    label != null && (label.toUpperCase() === "LP" || /liquidity/i.test(label)),
  );
  return { top10Share: sumUnits / UNITS_PER_SHARE, counted: 10, holders, includesLp };
}

function dataList(data) {
  if (Array.isArray(data?.data)) return data.data;
  return Array.isArray(data) ? data : null;
}

export function parseWalletBalances(data) {
  const list = dataList(data);
  if (!list) return null;
  const holdings = [];
  for (const item of list) {
    const entry = attrs(item);
    const valueUsd = numeric(entry?.value_usd);
    if (valueUsd == null) continue;
    holdings.push({
      name: findStr(entry, ["name"]),
      symbol: findStr(entry, ["symbol"]),
      valueUsd,
      change24h: findNum(entry, ["price_change_percentage_24h"])
        ?? findNum(entry, ["change_24h_percentage"])
        ?? findNum(entry, ["change_percentage_24h"])
        ?? findNum(entry, ["change_24h"]),
    });
  }
  if (list.length && !holdings.length) return null;
  holdings.sort((a, b) => b.valueUsd - a.valueUsd);
  return { holdings };
}

export function parseNewsItems(data) {
  const list = attrsList(data);
  return list.map((n) => ({
    title: findStr(n, ["title"]) || "",
    url: findStr(n, ["url"]) || "",
    publishedAt: findStr(n, ["published_at", "created_at"]) || "",
  })).filter((n) => n.title);
}
