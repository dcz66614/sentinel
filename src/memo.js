// Sentinel — memo rendering.
//
// Every number in the memo cites the API call it came from (CoinGecko c1, c2,
// or Solana RPC r1). Missing data is written as
// "not available" — never invented, never filled in from a guess.

function fmtUsd(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "n/a";
  if (Math.abs(n) >= 1) return `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  return `$${n.toFixed(6)}`;
}

function fmtPct(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "n/a";
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
}

function fmtInt(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "n/a";
  return Math.round(n).toLocaleString("en-US");
}

function fmtExactDecimal(value) {
  return value.replace(/^\d+/, (whole) => whole.replace(/\B(?=(\d{3})+(?!\d))/g, ","));
}

function fmtAuthority(authority, info) {
  if (authority?.state === "live") {
    return authority.address ? `LIVE — ${authority.address}` : "LIVE (CoinGecko reports an authority is set)";
  }
  if (authority?.state === "renounced") return "renounced";
  if (info?.callId && !info.unavailable) return "could not be checked (CoinGecko did not report it)";
  if (String(info?.unavailable || "").includes("Analyst key")) return "not checked — needs the Analyst key";
  return "could not be checked";
}

function callRef(calls, id) {
  return id && calls.some((c) => c.id === id) ? ` [${id}]` : "";
}

function fmtNewsStatus(news) {
  if (Array.isArray(news?.items)) return "no linked headlines found";
  if (String(news?.unavailable || "").includes("Analyst key")) {
    return "headlines could not be checked — needs the Analyst key";
  }
  return "headlines could not be checked";
}

function shortAddress(address) {
  return address ? `${address.slice(0, 8)}…` : "address not reported";
}

function sourcesSection(calls) {
  const lines = calls.map(
    (c) => `- ${c.id}: ${c.method || "GET"} ${c.path} — HTTP ${c.status ?? "status unavailable"} (${c.ms} ms)`,
  );
  return ["## Sources", "", ...lines].join("\n");
}

const DISCLAIMER =
  "_Not financial advice. The risk score and verdict are computed by Sentinel " +
  "from public data; they are not CoinGecko fields. Do your own research._";
const ATTRIBUTION = "_Data: CoinGecko API._";
const DAY_MS = 86_400_000;

function timingLine(history, calls) {
  const byDay = new Map();
  for (const [ts, price] of history?.points ?? []) {
    if (Number.isFinite(new Date(ts).getTime())) {
      byDay.set(Math.floor(ts / DAY_MS), price);
    }
  }
  if (byDay.size < 2) return null;

  let hasConsecutivePair = false;
  let biggest = null;
  for (const [day, price] of byDay) {
    if (!byDay.has(day - 1)) continue;
    hasConsecutivePair = true;
    const previous = byDay.get(day - 1);
    if (previous <= 0) continue;
    const change = ((price - previous) / previous) * 100;
    if (Number.isFinite(change) && (!biggest || Math.abs(change) > Math.abs(biggest.change))) {
      biggest = { change, day };
    }
  }
  const ref = callRef(calls, history.callId);
  if (biggest) {
    const date = new Date(biggest.day * DAY_MS).toISOString().split("T")[0];
    return `- **Timing:** the largest observed consecutive-day change was ${fmtPct(biggest.change)} on ${date}${ref}`;
  }
  if (!hasConsecutivePair) {
    return `- **Timing:** the available daily closes are not consecutive, so no single-day change can be isolated from this window${ref}`;
  }
  return `- **Timing:** a percentage change could not be calculated from the consecutive daily closes${ref}`;
}

/**
 * Render the due-diligence memo as Markdown.
 * @param {object} d - collected data (any optional field may be null)
 */
export function renderDiligenceMemo(d) {
  const { token, risk, calls, generatedAt } = d;
  const sources = d.rpcCall ? [...calls, d.rpcCall] : calls;
  const rpcRef = callRef(sources, d.rpcCall?.id);
  const infoCall = d.info?.callId;
  const holderCall = d.holders?.callId;
  const poolCall = d.pools?.callId;
  const priceCall = d.price?.callId;
  const findingCalls = {
    mintAuthority: infoCall,
    freezeAuthority: infoCall,
    gtScore: infoCall,
    concentration: holderCall,
    liquidity: poolCall,
    change24h: priceCall,
  };
  const lines = [];
  lines.push(`# Sentinel — due diligence: ${token.name || token.address}`);
  lines.push("");
  lines.push(`**Token:** ${token.name || "unknown"} (${token.symbol || "?"}) — \`${token.address}\``);
  lines.push(`**Generated:** ${generatedAt}`);
  lines.push("");
  lines.push(`## Verdict: ${risk.verdict} (risk score ${risk.score}/100)`);
  lines.push("");
  if (risk.findings.length === 0) {
    lines.push("No risk findings from the signals checked. That is not a clean bill of health — see the unavailable signals below.");
  } else {
    for (const f of risk.findings) {
      lines.push(`- **+${f.points}** — ${f.reason}${callRef(calls, findingCalls[f.signal])}`);
    }
  }
  if (risk.unavailable.length > 0) {
    lines.push("");
    lines.push("**Could not be checked:**");
    const unavailableCalls = [
      ["mint authority", infoCall],
      ["freeze authority", infoCall],
      ["gt score", infoCall],
      ["holder concentration", holderCall ?? infoCall],
      ["liquidity", poolCall],
      ["pool liquidity", poolCall],
    ];
    for (const u of risk.unavailable) {
      const source = unavailableCalls.find(([prefix]) => u.toLowerCase().startsWith(prefix));
      lines.push(`- ${u}${callRef(calls, source?.[1])}`);
    }
  }
  lines.push("");
  lines.push("## Key numbers");
  lines.push("");
  const priceRef = callRef(calls, priceCall);
  const infoRef = callRef(calls, infoCall);
  const poolRef = callRef(calls, poolCall);
  const keyNote = String(d.info?.unavailable || "").includes("Analyst key") ? " (onchain data — needs the Analyst key)" : "";
  const gtScore = Number.isFinite(d.info?.gtScore) ? d.info.gtScore.toFixed(2) : "n/a";
  lines.push(`- Price: ${fmtUsd(d.price?.usd)}${priceRef}`);
  lines.push(`- 24h change: ${fmtPct(d.price?.change24h)}${priceRef}`);
  lines.push(`- 24h volume: ${fmtUsd(d.price?.volume24h)}${priceRef}`);
  lines.push(`- Market cap: ${fmtUsd(d.price?.marketCapUsd)}${priceRef}`);
  lines.push(`- Top-pool liquidity: ${fmtUsd(d.pools?.top?.[0]?.liquidityUsd)}${poolRef || keyNote}`);
  lines.push(`- GT score: ${gtScore}${infoRef || keyNote}`);
  lines.push(`- Holders: ${fmtInt(d.info?.holders)}${infoRef || keyNote}`);
  lines.push(`- Mint authority: ${fmtAuthority(d.info?.mintAuthority, d.info)}${infoRef}`);
  lines.push(`- Freeze authority: ${fmtAuthority(d.info?.freezeAuthority, d.info)}${infoRef}`);
  lines.push("");
  if (d.pools?.top?.length) {
    lines.push("## Top pools");
    lines.push("");
    for (const p of d.pools.top.slice(0, 3)) {
      const short = shortAddress(p.address);
      const pool = p.name ? `${p.name} (${short})` : short;
      lines.push(`- ${pool} — liquidity ${fmtUsd(p.liquidityUsd)}, 24h volume ${fmtUsd(p.volume24h)}${poolRef}`);
    }
    lines.push("");
  }
  if (d.holders?.top10Share != null) {
    lines.push(`## Holders — top 10 addresses hold ${(d.holders.top10Share * 100).toFixed(1)}% of supply${callRef(calls, holderCall)}`);
    lines.push("");
    if (Array.isArray(d.holders.holders)) {
      for (const h of d.holders.holders) {
        const label = h.label ? ` (${h.label})` : "";
        lines.push(`- #${h.rank} \`${shortAddress(h.address)}\`${label} — ${h.percentage.toFixed(1)}%`);
      }
    } else {
      lines.push("- Per-holder breakdown not reported; share from CoinGecko's holder distribution.");
    }
    lines.push("");
  }
  if (d.history?.points?.length) {
    const pts = d.history.points;
    const first = pts[0][1];
    const last = pts[pts.length - 1][1];
    const chg = first > 0 ? ((last - first) / first) * 100 : null;
    const prices = pts.map((p) => p[1]);
    lines.push(`## Price history — last 7 days${callRef(calls, d.history.callId)}`);
    lines.push("");
    lines.push(`- 7-day change: ${fmtPct(chg)} (from ${fmtUsd(first)} to ${fmtUsd(last)}, ${pts.length} points)`);
    lines.push(`- 7-day high: ${fmtUsd(Math.max(...prices))}; low: ${fmtUsd(Math.min(...prices))}`);
    lines.push("");
  }
  const newsSucceeded = Array.isArray(d.news?.items);
  const newsRef = callRef(calls, d.news?.callId);
  if (newsSucceeded && d.news.items.length) {
    lines.push(`## News${newsRef}`);
    lines.push("");
    for (const n of d.news.items.slice(0, 5)) {
      lines.push(`- [${n.title}](${n.url}) — ${n.publishedAt || ""}`);
    }
    lines.push("");
  } else if (newsSucceeded || d.news?.unavailable) {
    lines.push(`## News — ${fmtNewsStatus(d.news)}${newsRef}`);
    lines.push("");
  }
  if (d.onchain) {
    const { supply, supplyExact, decimals, rpc, verified, discrepancy, nativeMint, impliedSupply, zeroUncorroborated } = d.onchain;
    const rpcSource = `Solana RPC getTokenSupply (${rpc || "host unavailable"})${rpcRef}`;
    if (verified) {
      const formattedSupply = fmtExactDecimal(supplyExact ?? String(supply));
      lines.push(`## On-chain verification — token supply ${formattedSupply} (decimals ${decimals}) via ${rpcSource}`);
    } else if (discrepancy && nativeMint) {
      const estimate = impliedSupply.toLocaleString("en-US", { maximumSignificantDigits: 6 });
      lines.push(`## On-chain verification — the wrapped-SOL native mint's mint-account supply reads 0 by design via ${rpcSource}. CoinGecko market cap / price implies ~${estimate} in circulation${priceRef}. Supply could not be verified from the mint account.`);
    } else if (discrepancy) {
      lines.push(`## On-chain verification — the supply reported by ${rpcSource} disagrees with CoinGecko's market data${priceRef}. Supply could not be verified.`);
    } else if (zeroUncorroborated) {
      lines.push(`## On-chain verification — the mint account reports a supply of 0 via ${rpcSource}, but nothing corroborates it. Supply could not be verified.`);
    } else {
      lines.push(`## On-chain verification — supply could not be verified via ${rpcSource}.`);
    }
    lines.push("");
  }
  lines.push(sourcesSection(sources));
  lines.push("");
  lines.push(ATTRIBUTION);
  lines.push(DISCLAIMER);
  lines.push("");
  return lines.join("\n");
}

/**
 * Render the "why did it move" explainer as Markdown.
 */
export function renderMoveMemo(d) {
  const { token, risk, calls, generatedAt } = d;
  const chg = d.price?.change24h;
  const hasHeadlines = Array.isArray(d.news?.items) && d.news.items.length > 0;
  const newsRef = callRef(calls, d.news?.callId);
  const newsLine = hasHeadlines
    ? `- **News:** ${d.news.items.length} recent headline(s) mention this token (see below).${newsRef}`
    : `- **News:** ${fmtNewsStatus(d.news)}${newsRef}.`;
  const lines = [];
  lines.push(`# Sentinel — why did it move: ${token.name || token.address}`);
  lines.push("");
  lines.push(`**Token:** ${token.name || "unknown"} (${token.symbol || "?"}) — \`${token.address}\``);
  lines.push(`**Generated:** ${generatedAt}`);
  lines.push("");
  lines.push(`## The move — 24h change ${fmtPct(chg)} (price ${fmtUsd(d.price?.usd)})${callRef(calls, d.price?.callId)}`);
  lines.push("");
  if (typeof chg === "number" && Math.abs(chg) < 5) {
    lines.push("No sharp move in the last 24 hours (under 5%). Nothing to explain — the token is roughly flat.");
    lines.push("");
    lines.push(newsLine);
    lines.push("");
  } else {
    lines.push("### Possible drivers (evidence below — correlation, not proof)");
    lines.push("");
    lines.push(newsLine);
    if (d.pools?.top?.length) {
      const p = d.pools.top[0];
      lines.push(`- **Pool activity:** top pool 24h volume ${fmtUsd(p.volume24h)} against liquidity ${fmtUsd(p.liquidityUsd)} — high volume relative to liquidity can move a thin pool fast.${callRef(calls, d.pools.callId)}`);
    }
    const timing = timingLine(d.history, calls);
    if (timing) lines.push(timing);
    lines.push("");
  }
  if (hasHeadlines) {
    lines.push(`## Headlines${newsRef}`);
    lines.push("");
    for (const n of d.news.items.slice(0, 5)) {
      lines.push(`- [${n.title}](${n.url}) — ${n.publishedAt || ""}`);
    }
    lines.push("");
  }
  if (d.insights?.items?.length) {
    lines.push(`## Insights${callRef(calls, d.insights.callId)}`);
    lines.push("");
    for (const n of d.insights.items.slice(0, 5)) {
      lines.push(`- ${n.title || n.content?.slice(0, 160) || ""}`);
    }
    lines.push("");
  }
  lines.push(`## Context — risk verdict ${risk.verdict} (${risk.score}/100)`);
  lines.push("");
  lines.push(sourcesSection(calls));
  lines.push("");
  lines.push(ATTRIBUTION);
  lines.push(DISCLAIMER);
  lines.push("");
  return lines.join("\n");
}

/** Render the wallet memo as Markdown. */
export function renderWalletMemo(d) {
  const { wallet, calls, generatedAt } = d;
  const ref = callRef(calls, wallet.callId);
  const lines = [];
  lines.push(`# Sentinel — wallet check: \`${wallet.address}\``);
  lines.push("");
  lines.push(`**Generated:** ${generatedAt}`);
  lines.push("");
  if (!wallet.holdings) {
    lines.push(`## Holdings — not available (${wallet.unavailable || "endpoint failed"})`);
    lines.push("");
    if (["HTTP 401", "HTTP 403"].includes(wallet.unavailable)) {
      lines.push("Wallet balances need the CoinGecko Analyst plan. Run with a pro API key (COINGECKO_API_KEY) to enable this command.");
      lines.push("");
    }
  } else if (wallet.holdings.length === 0) {
    lines.push(`## Holdings — no holdings at or above $1 reported${ref}`);
    lines.push("");
    lines.push("The endpoint returned no holdings at or above the $1 reporting floor.");
    lines.push("");
  } else {
    const total = wallet.holdings.reduce((s, h) => s + (h.valueUsd || 0), 0);
    lines.push(`## Holdings — total value ${fmtUsd(total)}${ref}`);
    lines.push("");
    for (const h of wallet.holdings.slice(0, 10)) {
      const share = total > 0 ? ((h.valueUsd / total) * 100).toFixed(1) : "0.0";
      lines.push(`- ${h.name || h.symbol} (${h.symbol}) — ${fmtUsd(h.valueUsd)} (${share}% of wallet), 24h ${fmtPct(h.change24h)}`);
    }
    lines.push("");
    const top = wallet.holdings[0];
    if (top && total > 0 && top.valueUsd / total > 0.5) {
      lines.push(`**Concentration flag:** ${top.symbol} is ${(top.valueUsd / total * 100).toFixed(1)}% of this wallet — a single-token shock dominates the portfolio.${ref}`);
      lines.push("");
    }
  }
  lines.push(sourcesSection(calls));
  lines.push("");
  lines.push(ATTRIBUTION);
  lines.push(DISCLAIMER);
  lines.push("");
  return lines.join("\n");
}
