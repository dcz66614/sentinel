#!/usr/bin/env node
// Sentinel — Solana token due-diligence agent (Long Tail, AI Agents track).
//
//   node src/cli.js diligence <mint> [--json] [--out <file>] [--verify-onchain]
//   node src/cli.js move <mint> [--json] [--out <file>]
//   node src/cli.js wallet <address> [--json] [--out <file>]
//
// Two data tiers. CoinGecko's onchain endpoints require an API key, so:
//   - Tier 1 (no key): classic endpoints — /coins/solana/contract/{mint},
//     /coins/{id}/market_chart, /simple/price, /global. Works now, keyless.
//   - Tier 2 (COINGECKO_API_KEY set): the onchain endpoints add mint/freeze
//     authority, holder concentration, pool liquidity, news and insights,
//     and wallet balances.
// Signals a tier cannot provide are listed as "could not be checked" —
// never invented. Every number cites the API call it came from.

import { readFileSync, writeFileSync, writeSync, existsSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CgClient } from "./coingecko.js";
import { scoreRisk } from "./risk.js";
import { renderDiligenceMemo, renderMoveMemo, renderWalletMemo } from "./memo.js";
import { verifyTokenSupply, DEFAULT_RPC_URL } from "./solana.js";
import { parseContract, parseMarketChart, parseInfo, parsePools, parseTopHolders, parseNewsItems, parseWalletBalances } from "./parse.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const WRAPPED_SOL = "So11111111111111111111111111111111111111112";

function loadEnv() {
  const env = {};
  for (const dir of [process.cwd(), join(HERE, "..")]) {
    const p = join(dir, ".env");
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!m || line.trim().startsWith("#")) continue;
      env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  for (const k of ["COINGECKO_API_KEY", "COINGECKO_BASE_URL", "SOLANA_RPC_URL"]) {
    if (process.env[k]) env[k] = process.env[k];
  }
  return env;
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
function isAddress(s) {
  return typeof s === "string" && BASE58.test(s);
}

function makeClient(env) {
  return new CgClient({
    apiKey: env.COINGECKO_API_KEY || "",
    baseUrl: env.COINGECKO_BASE_URL || "",
  });
}

export async function collectDiligence(client, mint, {
  verifyOnchain = false,
  rpcUrl = DEFAULT_RPC_URL,
  rpcFetchImpl,
} = {}) {
  const hasKey = Boolean(client.apiKey);
  const keyNote = "needs the CoinGecko Analyst key (onchain endpoints require an API key)";

  // Tier 1 (keyless, required): the classic coin record for this mint.
  let contract;
  try {
    const { data, call } = await client.get(`/coins/solana/contract/${mint}`);
    contract = { ...parseContract(data), callId: call.id };
  } catch (err) {
    if (err.status === 404) {
      throw new Error(
        `Token ${mint} is not listed on CoinGecko (no coin record). ` +
        `The onchain endpoints can still price it, but they need an API key — ` +
        `run with COINGECKO_API_KEY set (claim one at https://tally.so/r/4arjxO).`,
      );
    }
    throw err;
  }

  const price = {
    usd: contract.priceUsd,
    change24h: contract.change24h,
    volume24h: contract.volume24h,
    marketCapUsd: contract.marketCapUsd,
    callId: contract.callId,
  };

  // Tier 1: 7-day price history.
  let history = null;
  if (contract.id) {
    const { data, call } = await client.get(
      `/coins/${contract.id}/market_chart`,
      { vs_currency: "usd", days: 7 },
      { optional: true },
    );
    const parsed = data ? parseMarketChart(data) : null;
    history = parsed ? { ...parsed, callId: call.id } : null;
  }

  // Tier 2 (key only): onchain safety signals.
  let info = null;
  let pools = null;
  let holders = null;
  let news = null;
  let insights = null;
  if (hasKey) {
    const infoRes = await client.get(`/onchain/networks/solana/tokens/${mint}/info`, {}, { optional: true });
    info = infoRes.data != null
      ? { ...parseInfo(infoRes.data), callId: infoRes.call.id }
      : { unavailable: `token info not available (HTTP ${infoRes.call.status})`, callId: infoRes.call.id };

    const tokenRes = await client.get(`/onchain/networks/solana/tokens/${mint}`, { include: "top_pools" }, { optional: true });
    pools = { ...parsePools(tokenRes.data), callId: tokenRes.call.id };

    const holdersRes = await client.get(`/onchain/networks/solana/tokens/${mint}/top_holders`, {}, { optional: true });
    const parsedHolders = parseTopHolders(holdersRes.data);
    if (parsedHolders) {
      holders = { ...parsedHolders, callId: holdersRes.call.id };
    } else if (info.holdersTop10Share != null) {
      holders = { top10Share: info.holdersTop10Share, callId: info.callId };
    } else if (holdersRes.call.status === 200) {
      holders = { unavailable: "top holders not reported for this token", callId: holdersRes.call.id };
    } else {
      holders = { unavailable: `top holders not available (HTTP ${holdersRes.call.status})`, callId: holdersRes.call.id };
    }

    const coinId = info.coinId || contract.id;
    if (coinId) {
      const newsRes = await client.get("/news", { coin_id: coinId, per_page: 5 }, { optional: true });
      news = newsRes.data
        ? { items: parseNewsItems(newsRes.data), callId: newsRes.call.id }
        : { unavailable: `news not available (HTTP ${newsRes.call.status})`, callId: newsRes.call.id };
      const insRes = await client.get("/insights", { coin_id: coinId, per_page: 5 }, { optional: true });
      insights = insRes.data
        ? { items: parseNewsItems(insRes.data), callId: insRes.call.id }
        : { unavailable: `insights not available (HTTP ${insRes.call.status})`, callId: insRes.call.id };
    }
  } else {
    info = { unavailable: keyNote };
    holders = { unavailable: keyNote };
    news = { unavailable: keyNote };
    insights = { unavailable: keyNote };
  }

  const liquidityUsd = pools?.top?.[0]?.liquidityUsd ?? null;

  let onchain = null;
  let rpcCall;
  if (verifyOnchain) {
    let rpc = null;
    try {
      rpc = new URL(rpcUrl).host;
    } catch {
      // The verifier reports the failed attempt even when the URL has no valid host.
    }
    const r = await verifyTokenSupply(mint, { rpcUrl, fetchImpl: rpcFetchImpl });
    rpcCall = {
      id: "r1", method: "POST", path: `getTokenSupply ${mint} via ${rpc || "host unavailable"}`,
      status: r.status, ms: r.ms,
    };
    const impliedSupply = Number.isFinite(price.marketCapUsd) && Number.isFinite(price.usd) && price.usd > 0
      ? price.marketCapUsd / price.usd
      : null;
    const supplyIsZero = r.supplyExact === "0";
    const contradicted = impliedSupply > 0
      || info?.holders > 0
      || pools?.top?.some((p) => (p.liquidityUsd ?? 0) > 0);
    const zeroCorroborated = impliedSupply === 0 && !contradicted;
    if (!r.verified) {
      onchain = { verified: false, error: r.error, rpc };
    } else if (supplyIsZero && impliedSupply > 0) {
      onchain = { verified: false, discrepancy: true, rpcSupply: 0, impliedSupply, nativeMint: mint === WRAPPED_SOL, rpc };
    } else if (supplyIsZero && !zeroCorroborated) {
      onchain = { verified: false, zeroUncorroborated: true, rpcSupply: 0, rpc };
    } else {
      onchain = { verified: true, supply: r.supply, supplyExact: r.supplyExact, decimals: r.decimals, rpc };
    }
  }

  const risk = scoreRisk({
    mintAuthority: info.mintAuthority ?? null,
    freezeAuthority: info.freezeAuthority ?? null,
    top10Share: holders?.top10Share ?? null,
    top10IncludesLp: holders?.includesLp ?? false,
    liquidityUsd,
    gtScore: info.gtScore ?? null,
    change24h: price.change24h,
  });
  if (!hasKey) {
    // Drop the generic "not available" lines scoreRisk added for the same
    // signals, so each missing signal appears once, with the key reason.
    const covered = ["mint authority", "freeze authority", "holder concentration", "liquidity", "pool liquidity"];
    risk.unavailable = risk.unavailable.filter(
      (u) => !covered.some((b) => u.toLowerCase().startsWith(b)),
    );
    for (const u of [
      "mint authority (onchain token info)",
      "freeze authority (onchain token info)",
      "holder concentration (onchain top holders)",
      "pool liquidity (onchain token data)",
    ]) {
      risk.unavailable.push(`${u} — ${keyNote}`);
    }
  }

  return {
    token: { address: mint, name: contract.name, symbol: contract.symbol },
    price, info, pools, holders, history, news, insights, onchain,
    ...(rpcCall && { rpcCall }),
    risk, calls: client.calls,
    generatedAt: new Date().toISOString(),
    plan: client.plan,
  };
}

function emit(output, { json, out }) {
  if (out) writeFileSync(out, output, "utf8");
  process.stdout.write(output + (output.endsWith("\n") ? "" : "\n"));
}

function usage() {
  return [
    "Sentinel — Solana token due-diligence agent",
    "",
    "Usage:",
    "  node src/cli.js diligence <mint> [--json] [--out <file>] [--verify-onchain]",
    "  node src/cli.js move <mint> [--json] [--out <file>]",
    "  node src/cli.js wallet <address> [--json] [--out <file>]",
    "",
    `Example: node src/cli.js diligence ${WRAPPED_SOL}`,
    "",
    "Env (.env or environment): COINGECKO_API_KEY (pro Analyst key; without",
    "it the public endpoint is used and onchain signals are unavailable),",
    "COINGECKO_BASE_URL, SOLANA_RPC_URL.",
  ].join("\n");
}

async function main(argv) {
  const [cmd, target, ...rest] = argv;
  const json = rest.includes("--json");
  const outIdx = rest.indexOf("--out");
  const out = outIdx >= 0 ? rest[outIdx + 1] : null;
  const verifyOnchain = rest.includes("--verify-onchain");
  if (!cmd || !target || !["diligence", "move", "wallet"].includes(cmd)) {
    writeSync(process.stdout.fd, usage() + "\n");
    process.exitCode = 2;
    return;
  }
  if (!isAddress(target)) {
    writeSync(process.stderr.fd, `error: "${target}" is not a valid Solana address (base58, 32-44 chars)\n`);
    process.exitCode = 2;
    return;
  }
  const env = loadEnv();
  const client = makeClient(env);
  try {
    if (cmd === "wallet") {
      const { data, call } = await client.get(
        `/onchain/wallets/${target}/balances`,
        { networks: "solana", per_page: 100, value_usd_min: 1 },
        { optional: true },
      );
      let wallet;
      const parsed = parseWalletBalances(data);
      if (parsed) {
        wallet = { address: target, holdings: parsed.holdings, callId: call.id };
      } else if (data != null) {
        wallet = { address: target, holdings: null, unavailable: "unrecognized wallet response — could not be checked" };
      } else {
        wallet = { address: target, holdings: null, unavailable: `HTTP ${call.status}` };
      }
      const d = { wallet, calls: client.calls, generatedAt: new Date().toISOString(), plan: client.plan };
      const output = json ? JSON.stringify(d, null, 2) : renderWalletMemo(d);
      emit(output, { json, out });
      return;
    }

    const d = await collectDiligence(client, target, {
      verifyOnchain,
      rpcUrl: env.SOLANA_RPC_URL || DEFAULT_RPC_URL,
    });
    if (cmd === "move") {
      const output = json ? JSON.stringify(d, null, 2) : renderMoveMemo(d);
      emit(output, { json, out });
    } else {
      const output = json ? JSON.stringify(d, null, 2) : renderDiligenceMemo(d);
      emit(output, { json, out });
    }
  } catch (err) {
    process.stderr.write(`error: ${err.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2));
}
