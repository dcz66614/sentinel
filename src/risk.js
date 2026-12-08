// Sentinel — transparent, rule-based risk scoring for a Solana token.
//
// Pure functions: no I/O, fully unit-tested. The score is computed by
// Sentinel from public data. It is NOT a CoinGecko field, and it is NOT
// financial advice — every finding carries the reason in plain words so a
// reader can disagree with it.

export const VERDICTS = ["WATCH", "CAUTION", "AVOID"];

function isLive(authority) {
  // CoinGecko returns the authority address as a string, or null when the
  // authority is renounced. Empty string counts as renounced too.
  return typeof authority === "string" && authority.length > 0;
}

/**
 * @param {object} input
 * @param {string|null} [input.mintAuthority] - mint authority address or null
 * @param {string|null} [input.freezeAuthority] - freeze authority address or null
 * @param {number|null} [input.top10Share] - fraction 0..1 of supply held by top 10 holders
 * @param {number|null} [input.liquidityUsd] - USD liquidity of the top pool
 * @param {number|null} [input.gtScore] - CoinGecko GT score 0..100
 * @param {number|null} [input.change24h] - 24h price change in percent
 * @returns {{score:number, verdict:string, findings:Array<{points:number, reason:string}>, unavailable:string[]}}
 */
export function scoreRisk({
  mintAuthority = null,
  freezeAuthority = null,
  top10Share = null,
  liquidityUsd = null,
  gtScore = null,
  change24h = null,
} = {}) {
  const findings = [];
  const unavailable = [];

  if (isLive(mintAuthority)) {
    findings.push({ points: 30, reason: "Mint authority still live — new tokens can be minted" });
  }
  if (isLive(freezeAuthority)) {
    findings.push({ points: 20, reason: "Freeze authority still live — transfers can be frozen" });
  }

  if (typeof top10Share === "number") {
    if (top10Share > 0.5) {
      findings.push({ points: 20, reason: `Top 10 holders own ${(top10Share * 100).toFixed(0)}% of supply — concentration / dump risk` });
    } else if (top10Share > 0.3) {
      findings.push({ points: 10, reason: `Top 10 holders own ${(top10Share * 100).toFixed(0)}% of supply — elevated concentration` });
    }
  } else {
    unavailable.push("holder concentration (top holders not available on this plan)");
  }

  if (typeof liquidityUsd === "number") {
    if (liquidityUsd < 10_000) {
      findings.push({ points: 15, reason: `Top-pool liquidity only $${Math.round(liquidityUsd).toLocaleString("en-US")} — thin market, easy to move` });
    } else if (liquidityUsd < 50_000) {
      findings.push({ points: 5, reason: `Top-pool liquidity $${Math.round(liquidityUsd).toLocaleString("en-US")} — low liquidity` });
    }
  } else {
    unavailable.push("liquidity (no pool data)");
  }

  if (typeof gtScore === "number") {
    if (gtScore < 30) {
      findings.push({ points: 10, reason: `CoinGecko GT score ${gtScore} — low trust score` });
    } else if (gtScore < 50) {
      findings.push({ points: 5, reason: `CoinGecko GT score ${gtScore} — below-average trust score` });
    }
  } else {
    unavailable.push("GT score (not reported for this token)");
  }

  if (typeof change24h === "number" && Math.abs(change24h) > 50) {
    findings.push({ points: 5, reason: `24h move of ${change24h.toFixed(1)}% — extreme volatility` });
  }

  const score = Math.min(100, findings.reduce((s, f) => s + f.points, 0));
  const verdict = score >= 60 ? "AVOID" : score >= 30 ? "CAUTION" : "WATCH";
  return { score, verdict, findings, unavailable };
}
