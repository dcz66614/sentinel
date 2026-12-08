// Sentinel — memo rendering.
//
// Every number in the memo cites the CoinGecko call it came from (call ids
// like c1, c2 from the client's call log). Missing data is written as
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

function callRef(calls, id) {
  const c = calls.find((x) => x.id === id);
  return c ? `[${id}]` : "";
}

function sourcesSection(calls) {
  const lines = calls.map(
    (c) => `- ${c.id}: GET ${c.path} — HTTP ${c.status} (${c.ms} ms)`,
  );
  return ["## Sources", "", ...lines].join("\n");
}

const DISCLAIMER =
  "_Not financial advice. The risk score and verdict are computed by Sentinel " +
  "from public data; they are not CoinGecko fields. Do your own research._";
const ATTRIBUTION = "_Data: CoinGecko API._";

/**
 * Render the due-diligence memo as Markdown.
 * @param {object} d - collected data (any optional field may be null)
 */
export function renderDiligenceMemo(d) {
  const { token, risk, calls, generatedAt } = d;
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
      lines.push(`- **+${f.points}** — ${f.reason}`);
    }
  }
  if (risk.unavailable.length > 0) {
    lines.push("");
    lines.push("**Could not be checked:**");
    for (const u of risk.unavailable) lines.push(`- ${u}`);
  }
  lines.push("");
  lines.push("## Key numbers");
  lines.push("");
  lines.push(`- Price: ${fmtUsd(d.price?.usd)} ${callRef(calls, d.price?.callId)}`);
  lines.push(`- 24h change: ${fmtPct(d.price?.change24h)} ${callRef(calls, d.price?.callId)}`);
  lines.push(`- 24h volume: ${fmtUsd(d.price?.volume24h)} ${callRef(calls, d.price?.callId)}`);
  lines.push(`- Market cap: ${fmtUsd(d.price?.marketCapUsd)} ${callRef(calls, d.price?.callId)}`);
  lines.push(`- Top-pool liquidity: ${fmtUsd(d.pools?.top?.[0]?.liquidityUsd)} ${d.pools ? callRef(calls, d.pools.callId) : "(onchain data — needs the Analyst key)"}`);
  lines.push(`- GT score: ${d.info?.gtScore ?? "n/a"} ${d.info?.callId ? callRef(calls, d.info.callId) : "(onchain data — needs the Analyst key)"}`);
  lines.push(`- Holders: ${fmtInt(d.info?.holders)} ${d.info?.callId ? callRef(calls, d.info.callId) : "(onchain data — needs the Analyst key)"}`);
  lines.push(`- Mint authority: ${d.info?.mintAuthority ? "LIVE — " + d.info.mintAuthority : d.info?.callId ? "renounced" : "not checked — needs the Analyst key"} ${d.info?.callId ? callRef(calls, d.info.callId) : ""}`);
  lines.push(`- Freeze authority: ${d.info?.freezeAuthority ? "LIVE — " + d.info.freezeAuthority : d.info?.callId ? "renounced" : "not checked — needs the Analyst key"} ${d.info?.callId ? callRef(calls, d.info.callId) : ""}`);
  lines.push("");
  if (d.pools?.top?.length) {
    lines.push("## Top pools");
    lines.push("");
    for (const p of d.pools.top.slice(0, 3)) {
      lines.push(`- ${p.name || p.address} — liquidity ${fmtUsd(p.liquidityUsd)}, 24h volume ${fmtUsd(p.volume24h)} ${callRef(calls, d.pools.callId)}`);
    }
    lines.push("");
  }
  if (d.holders?.top10Share != null) {
    lines.push(`## Holders — top 10 own ${(d.holders.top10Share * 100).toFixed(1)}% of supply ${callRef(calls, d.holders.callId)}`);
    lines.push("");
  }
  if (d.history?.points?.length) {
    const pts = d.history.points;
    const first = pts[0][1];
    const last = pts[pts.length - 1][1];
    const chg = first > 0 ? ((last - first) / first) * 100 : null;
    const prices = pts.map((p) => p[1]);
    lines.push(`## Price history — last 7 days ${callRef(calls, d.history.callId)}`);
    lines.push("");
    lines.push(`- 7-day change: ${fmtPct(chg)} (from ${fmtUsd(first)} to ${fmtUsd(last)}, ${pts.length} points)`);
    lines.push(`- 7-day high: ${fmtUsd(Math.max(...prices))}; low: ${fmtUsd(Math.min(...prices))}`);
    lines.push("");
  }
  if (d.news?.items?.length) {
    lines.push(`## News ${callRef(calls, d.news.callId)}`);
    lines.push("");
    for (const n of d.news.items.slice(0, 5)) {
      lines.push(`- [${n.title}](${n.url}) — ${n.publishedAt || ""}`);
    }
    lines.push("");
  } else if (d.news?.unavailable) {
    lines.push(`## News — not available (${d.news.unavailable})`);
    lines.push("");
  }
  if (d.onchain?.verified) {
    lines.push(`## On-chain verification — token supply ${fmtInt(d.onchain.supply)} (decimals ${d.onchain.decimals}) via Solana RPC ${callRef(calls, d.onchain.callId) || ""}`);
    lines.push("");
  } else if (d.onchain?.attempted) {
    lines.push("## On-chain verification — Solana RPC unreachable at run time; supply not verified directly.");
    lines.push("");
  }
  lines.push(sourcesSection(calls));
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
  const lines = [];
  lines.push(`# Sentinel — why did it move: ${token.name || token.address}`);
  lines.push("");
  lines.push(`**Token:** ${token.name || "unknown"} (${token.symbol || "?"}) — \`${token.address}\``);
  lines.push(`**Generated:** ${generatedAt}`);
  lines.push("");
  lines.push(`## The move — 24h change ${fmtPct(chg)} (price ${fmtUsd(d.price?.usd)}) ${callRef(calls, d.price?.callId)}`);
  lines.push("");
  if (typeof chg === "number" && Math.abs(chg) < 5) {
    lines.push("No sharp move in the last 24 hours (under 5%). Nothing to explain — the token is roughly flat.");
    lines.push("");
  } else {
    lines.push("### Possible drivers (evidence below — correlation, not proof)");
    lines.push("");
    if (d.news?.items?.length) {
      lines.push(`- **News:** ${d.news.items.length} recent headline(s) mention this token (see below). A headline close in time to the move is the most common explanation.`);
    } else {
      lines.push("- **News:** no linked headlines found in the data available — the move is not explained by news in this run.");
    }
    if (d.pools?.top?.length) {
      const p = d.pools.top[0];
      lines.push(`- **Pool activity:** top pool 24h volume ${fmtUsd(p.volume24h)} against liquidity ${fmtUsd(p.liquidityUsd)} — high volume relative to liquidity can move a thin pool fast.`);
    }
    if (d.history?.points?.length) {
      // Largest single-day move in the last 7 days, from daily closes.
      const byDay = new Map();
      for (const [ts, p] of d.history.points) {
        byDay.set(new Date(ts).toISOString().slice(0, 10), p);
      }
      const closes = [...byDay.values()];
      let biggest = null;
      for (let i = 1; i < closes.length; i++) {
        if (closes[i - 1] > 0) {
          const dayChg = ((closes[i] - closes[i - 1]) / closes[i - 1]) * 100;
          if (!biggest || Math.abs(dayChg) > Math.abs(biggest)) biggest = dayChg;
        }
      }
      if (biggest != null) {
        lines.push(`- **Timing:** the largest single-day move in the last 7 days was ${fmtPct(biggest)} — the move is ${Math.abs(biggest) >= 20 ? "concentrated in one day" : "spread over several days"}.`);
      }
    }
    lines.push("");
  }
  if (d.news?.items?.length) {
    lines.push(`## Headlines ${callRef(calls, d.news.callId)}`);
    lines.push("");
    for (const n of d.news.items.slice(0, 5)) {
      lines.push(`- [${n.title}](${n.url}) — ${n.publishedAt || ""}`);
    }
    lines.push("");
  }
  if (d.insights?.items?.length) {
    lines.push(`## Insights ${callRef(calls, d.insights.callId)}`);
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
  const lines = [];
  lines.push(`# Sentinel — wallet check: \`${wallet.address}\``);
  lines.push("");
  lines.push(`**Generated:** ${generatedAt}`);
  lines.push("");
  if (!wallet.holdings) {
    lines.push(`## Holdings — not available (${wallet.unavailable || "endpoint failed"})`);
    lines.push("");
    lines.push("Wallet balances need the CoinGecko Analyst plan. Run with a pro API key (COINGECKO_API_KEY) to enable this command.");
    lines.push("");
  } else {
    const total = wallet.holdings.reduce((s, h) => s + (h.valueUsd || 0), 0);
    lines.push(`## Holdings — total value ${fmtUsd(total)} ${callRef(calls, wallet.callId)}`);
    lines.push("");
    for (const h of wallet.holdings.slice(0, 10)) {
      const share = total > 0 ? ((h.valueUsd / total) * 100).toFixed(1) : "0.0";
      lines.push(`- ${h.name || h.symbol} (${h.symbol}) — ${fmtUsd(h.valueUsd)} (${share}% of wallet), 24h ${fmtPct(h.change24h)}`);
    }
    lines.push("");
    const top = wallet.holdings[0];
    if (top && total > 0 && top.valueUsd / total > 0.5) {
      lines.push(`**Concentration flag:** ${top.symbol} is ${(top.valueUsd / total * 100).toFixed(0)}% of this wallet — a single-token shock dominates the portfolio.`);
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
