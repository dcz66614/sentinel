// Sentinel — CLI validation tests (spawned, no network: bad input fails first).
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const run = promisify(execFile);
const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.js");

async function runCli(args) {
  try {
    const { stdout, stderr } = await run(process.execPath, [CLI, ...args], { timeout: 15000 });
    return { code: 0, stdout, stderr };
  } catch (err) {
    return { code: err.code, stdout: err.stdout || "", stderr: err.stderr || "" };
  }
}

test("no args prints usage and exits 2", async () => {
  const r = await runCli([]);
  assert.equal(r.code, 2);
  assert.match(r.stdout, /Usage:/);
});

test("unknown command exits 2", async () => {
  const r = await runCli(["frobnicate", "So11111111111111111111111111111111111111112"]);
  assert.equal(r.code, 2);
});

test("non-base58 address exits 2 with a clear error", async () => {
  const r = await runCli(["diligence", "not-an-address!!"]);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /not a valid Solana address/);
});

test("short address exits 2", async () => {
  const r = await runCli(["diligence", "abc"]);
  assert.equal(r.code, 2);
});
