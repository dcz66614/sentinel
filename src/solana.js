// Sentinel — optional direct Solana RPC verification.
//
// Best-effort only: the CoinGecko onchain endpoints are the primary Solana
// data source. This module lets `--verify-onchain` also check the mint
// directly against a Solana RPC node (getTokenSupply). It never throws — on
// any failure it returns { verified: false, error } and the memo says so.

export const DEFAULT_RPC_URL = "https://api.mainnet-beta.solana.com";

// Normalize the significand and exponent so comparisons happen before
// converting to Number, which can round distinct decimal values together.
function normalizeDecimal(digits, exponent) {
  const firstNonzero = digits.replace(/^0+/, "");
  if (!firstNonzero) return "0";
  const significand = firstNonzero.replace(/0+$/, "");
  return `${significand}e${exponent + BigInt(firstNonzero.length - significand.length)}`;
}

export function parseTokenSupply(value) {
  if (!value || typeof value !== "object") return null;
  try {
    const { amount, decimals, uiAmountString } = value;
    if (typeof amount !== "string" || !/^[0-9]+$/.test(amount)) return null;
    if (!Number.isInteger(decimals) || decimals < 0) return null;

    const exactSupply = normalizeDecimal(amount, -BigInt(decimals));
    if ("uiAmountString" in value) {
      const ui = typeof uiAmountString === "string"
        && /^([+-]?)([0-9]*)(?:\.([0-9]*))?(?:e([+-]?[0-9]+))?$/i.exec(uiAmountString);
      if (!ui) return null;
      const [, sign, whole, fraction = "", exponent = "0"] = ui;
      if (!whole && !fraction) return null;
      const exactUiAmount = normalizeDecimal(whole + fraction, BigInt(exponent) - BigInt(fraction.length));
      if (exactUiAmount !== exactSupply || (sign === "-" && exactUiAmount !== "0")) return null;
    }

    const supply = Number(exactSupply);
    if (!Number.isFinite(supply) || (supply === 0 && exactSupply !== "0")) return null;
    let supplyExact = "0";
    if (exactSupply !== "0") {
      const digits = amount.replace(/^0+/, "").padStart(decimals + 1, "0");
      const split = digits.length - decimals;
      const whole = digits.slice(0, split);
      const fraction = digits.slice(split).replace(/0+$/, "");
      supplyExact = fraction ? `${whole}.${fraction}` : whole;
    }
    return { supply, supplyExact, decimals };
  } catch {
    return null;
  }
}

/**
 * Verify a mint with optional { rpcUrl, fetchImpl }. Also accepts the original
 * positional form (rpcUrl, mint, fetchImpl).
 * @returns {Promise<{verified:boolean, supply?:number, supplyExact?:string, decimals?:number, status:number|null, ms:number, error?:string}>}
 */
export async function verifyTokenSupply(mintOrRpcUrl, optionsOrMint = {}, legacyFetchImpl) {
  const legacy = typeof optionsOrMint === "string";
  const mint = legacy ? optionsOrMint : mintOrRpcUrl;
  const { rpcUrl = DEFAULT_RPC_URL, fetchImpl = globalThis.fetch } = legacy
    ? { rpcUrl: mintOrRpcUrl, fetchImpl: legacyFetchImpl }
    : optionsOrMint;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  const start = performance.now();
  let status = null;
  const elapsed = () => Math.round(performance.now() - start);
  try {
    const res = await fetchImpl(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenSupply", params: [mint] }),
      signal: controller.signal,
    });
    status = res.status ?? null;
    if (!res.ok) throw new Error(`RPC HTTP ${status}`);
    const body = await res.json();
    if (body?.error != null) throw new Error(body.error.message || "RPC returned an error");
    const parsed = parseTokenSupply(body?.result?.value);
    if (!parsed) throw new Error("unexpected RPC token supply response");
    return { verified: true, ...parsed, status, ms: elapsed() };
  } catch (err) {
    return { verified: false, status, ms: elapsed(), error: String(err?.message || err) };
  } finally {
    clearTimeout(timer);
  }
}
