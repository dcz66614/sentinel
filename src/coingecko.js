// Sentinel — CoinGecko API client.
//
// The key (if any) lives in the environment only: COINGECKO_API_KEY.
// With a key the client talks to the pro endpoint, without one it talks to
// the public endpoint. The key is never logged, printed, or included in any
// output — the call log records paths, statuses and timings only.
//
// Every call gets an id (c1, c2, ...) so the memo can cite the exact call
// behind each number. Optional endpoints (Analyst+ ones) return null data
// instead of throwing when the plan does not cover them; the memo then says
// "not available", it never invents the data.

export const PUBLIC_BASE = "https://api.coingecko.com/api/v3";
export const PRO_BASE = "https://pro-api.coingecko.com/api/v3";

export class CgError extends Error {
  constructor(status, body) {
    super(`CoinGecko API ${status}${status === 429 ? " (rate limited — wait a minute and retry)" : ""}`);
    this.name = "CgError";
    this.status = status;
    this.body = body;
  }
}

function qs(params = {}) {
  const entries = Object.entries(params).filter(
    ([, v]) => v !== undefined && v !== null && v !== "",
  );
  return entries.length ? `?${new URLSearchParams(entries).toString()}` : "";
}

/**
 * @param {object} opts
 * @param {string} [opts.apiKey] - pro key; empty means public endpoint
 * @param {string} [opts.baseUrl] - explicit base override (for tests)
 * @param {function} [opts.fetchImpl] - fetch replacement (for tests)
 * @param {number} [opts.timeoutMs]
 */
export class CgClient {
  constructor({ apiKey = "", baseUrl = "", fetchImpl = fetch, timeoutMs = 15000 } = {}) {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl || (apiKey ? PRO_BASE : PUBLIC_BASE);
    this.plan = apiKey ? "pro (Analyst)" : "public (no key)";
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.calls = [];
    this.nextId = 1;
  }

  /**
   * GET a CoinGecko path, e.g. "/onchain/networks/solana/tokens/<addr>/info".
   * @param {string} path
   * @param {object} [params] query params
   * @param {object} [opts]
   * @param {boolean} [opts.optional] - return { data: null } on HTTP error instead of throwing
   * @returns {Promise<{data: any, call: object}>}
   */
  async get(path, params = {}, { optional = false } = {}) {
    const id = `c${this.nextId++}`;
    const url = this.baseUrl + path + qs(params);
    const headers = { accept: "application/json" };
    if (this.apiKey) headers["x-cg-pro-api-key"] = this.apiKey;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const t0 = Date.now();
    let res;
    try {
      res = await this.fetchImpl(url, { headers, signal: controller.signal });
    } catch (err) {
      clearTimeout(timer);
      const call = { id, method: "GET", path: path + qs(params), status: "network-error", ms: Date.now() - t0 };
      this.calls.push(call);
      if (optional) return { data: null, call };
      throw new Error(`Network error calling CoinGecko ${path}: ${err.message}`);
    }
    clearTimeout(timer);
    const ms = Date.now() - t0;
    const shown = path + qs(params);
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const call = { id, method: "GET", path: shown, status: res.status, ms };
      this.calls.push(call);
      if (optional) return { data: null, call };
      throw new CgError(res.status, body.slice(0, 200));
    }
    const data = await res.json();
    const call = { id, method: "GET", path: shown, status: res.status, ms };
    this.calls.push(call);
    return { data, call };
  }
}
