// Sentinel — transparent, rule-based risk scoring for a Solana token.
//
// Pure functions: no I/O, fully unit-tested. The score is computed by
// Sentinel from public data. It is NOT a CoinGecko field, and it is NOT
// financial advice — every finding carries the reason in plain words so a
// reader can disagree with it.

import { classifyAuthority } from "./parse.js";

export const VERDICTS = ["WATCH", "CAUTION", "AVOID"];

function authorityState(authority) {
  if (typeof authority === "object" && typeof authority?.state === "string") return authority.state;
  return classifyAuthority(authority).state;
}

/**
 * @param {object} input
 * @param {unknown} [input.mintAuthority] - raw or classified mint authority
 * @param {unknown} [input.freezeAuthority] - raw or classified freeze authority
 * @param {number|null} [input.top10Share] - fraction 0..1 of supply held by top 10 holders
 * @param {boolean} [input.top10IncludesLp] - whether the top 10 include liquidity-pool addresses
 * @param {number|null} [input.liquidityUsd] - USD liquidity of the top pool
 * @param {number|null} [input.gtScore] - CoinGecko GT score 0..100
 * @param {number|null} [input.change24h] - 24h price change in percent
 * @returns {{score:number, verdict:string, findings:Array<{signal:string, points:number, reason:string}>, unavailable:string[]}}
 */
export function scoreRisk({
  mintAuthority = null,
  freezeAuthority = null,
  top10Share = null,
  top10IncludesLp = false,
  liquidityUsd = null,
  gtScore = null,
  change24h = null,
} = {}) {
  const findings = [];
  const unavailable = [];

  const mintState = authorityState(mintAuthority);
  if (mintState === "live") {
    findings.push({ signal: "mintAuthority", points: 30, reason: "Mint authority still live — new tokens can be minted" });
  } else if (mintState !== "renounced") {
    unavailable.push("mint authority (CoinGecko did not report it for this token)");
  }
  const freezeState = authorityState(freezeAuthority);
  if (freezeState === "live") {
    findings.push({ signal: "freezeAuthority", points: 20, reason: "Freeze authority still live — transfers can be frozen" });
  } else if (freezeState !== "renounced") {
    unavailable.push("freeze authority (CoinGecko did not report it for this token)");
  }

  if (!Number.isFinite(top10Share)) {
    unavailable.push("holder concentration (top holders not reported for this token)");
  } else if (top10Share > 0.3) {
    const high = top10Share > 0.5;
    const description = high ? "concentration / dump risk" : "elevated concentration";
    const lpNote = top10IncludesLp
      ? ". This includes liquidity-pool addresses and may overstate individual holder concentration."
      : "";
    findings.push({
      signal: "concentration",
      points: high ? 20 : 10,
      reason: `Top 10 addresses hold ${(top10Share * 100).toFixed(1)}% of supply — ${description}${lpNote}`,
    });
  }

  if (Number.isFinite(liquidityUsd)) {
    if (liquidityUsd < 10_000) {
      findings.push({ signal: "liquidity", points: 15, reason: `Top-pool liquidity only $${Math.round(liquidityUsd).toLocaleString("en-US")} — thin market, easy to move` });
    } else if (liquidityUsd < 50_000) {
      findings.push({ signal: "liquidity", points: 5, reason: `Top-pool liquidity $${Math.round(liquidityUsd).toLocaleString("en-US")} — low liquidity` });
    }
  } else {
    unavailable.push("liquidity (no pool data)");
  }

  if (Number.isFinite(gtScore)) {
    if (gtScore < 30) {
      findings.push({ signal: "gtScore", points: 10, reason: `CoinGecko GT score ${gtScore.toFixed(2)} — low trust score` });
    } else if (gtScore < 50) {
      findings.push({ signal: "gtScore", points: 5, reason: `CoinGecko GT score ${gtScore.toFixed(2)} — below-average trust score` });
    }
  } else {
    unavailable.push("GT score (not reported for this token)");
  }

  if (Number.isFinite(change24h) && Math.abs(change24h) > 50) {
    findings.push({ signal: "change24h", points: 5, reason: `24h move of ${change24h.toFixed(1)}% — extreme volatility` });
  }

  const score = Math.min(100, findings.reduce((s, f) => s + f.points, 0));
  const verdict = score >= 60 ? "AVOID" : score >= 30 ? "CAUTION" : "WATCH";
  return { score, verdict, findings, unavailable };
}
