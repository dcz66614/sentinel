// Sentinel — optional direct Solana RPC verification.
//
// Best-effort only: the CoinGecko onchain endpoints are the primary Solana
// data source. This module lets `--verify-onchain` also check the mint
// directly against a Solana RPC node (getTokenSupply). It never throws — on
// any failure it returns { verified: false, error } and the memo says so.

export const DEFAULT_RPC_URL = "https://api.mainnet-beta.solana.com";

/**
 * @param {string} rpcUrl
 * @param {string} mint - base58 token mint address
 * @param {function} [fetchImpl]
 * @returns {Promise<{verified:boolean, supply?:number, decimals?:number, error?:string}>}
 */
export async function verifyTokenSupply(rpcUrl, mint, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetchImpl(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenSupply", params: [mint] }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { verified: false, error: `RPC HTTP ${res.status}` };
    const body = await res.json();
    const v = body?.result?.value;
    if (!v || typeof v.uiAmount !== "number") {
      return { verified: false, error: body?.error?.message || "unexpected RPC response" };
    }
    return { verified: true, supply: v.uiAmount, decimals: v.decimals };
  } catch (err) {
    clearTimeout(timer);
    return { verified: false, error: String(err?.message || err) };
  }
}
