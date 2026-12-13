#!/usr/bin/env node
// Unit tests for runtime/wasm-dom.mjs (DOM routes, state, async fetch, safe navigation).
import assert from "node:assert/strict";
import { createBrowserRoutes, isSafeRelativeHref } from "../runtime/wasm-dom.mjs";

// 1. Navigation safety guard
assert.equal(isSafeRelativeHref("/runs/run-1"), true);
assert.equal(isSafeRelativeHref("/runs?q=abc&tab=1"), true);
assert.equal(isSafeRelativeHref("//evil.example/x"), false);
assert.equal(isSafeRelativeHref("https://evil.example/"), false);
assert.equal(isSafeRelativeHref("javascript:alert(1)"), false);
assert.equal(isSafeRelativeHref("/\t/evil.example"), false);
assert.equal(isSafeRelativeHref("/a\\b"), false);
assert.equal(isSafeRelativeHref(""), false);

// 2. Host routes: state, storage, navigation, async http_send -> answer
const delivered = [];
const assigned = [];
const store = new Map();
const mockWin = {
  location: { pathname: "/runs", assign: (p) => assigned.push(p) },
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
  },
};
const mockFetch = async (url, init) => ({
  status: 200,
  text: async () => `${init.method} ${url} ${init.body ?? ""}`.trim(),
});

const routes = createBrowserRoutes(null, (route, payload) => delivered.push([route, payload]), {
  win: mockWin,
  fetchImpl: mockFetch,
});

// State
assert.equal(routes["runtime:state_get_int"]("count"), 0);
routes["runtime:state_set_int"](["count", "7"]);
assert.equal(routes["runtime:state_get_int"]("count"), 7);
routes["runtime:state_set_text"](["tab", "logs"]);
assert.equal(routes["runtime:state_get_text"]("tab"), "logs");

// Storage & location
routes["runtime:storage_set"](["theme", "dark"]);
assert.equal(routes["runtime:storage_get"]("theme"), "dark");
assert.equal(routes["runtime:dom_location_path"](), "/runs");

// Navigation allow & reject
routes["runtime:dom_navigate"]("/runs/run-1");
assert.deepEqual(assigned, ["/runs/run-1"]);
assert.throws(() => routes["runtime:dom_navigate"]("//evil.example"), /unsafe navigation target/);
assert.throws(() => routes["runtime:dom_navigate"]("javascript:alert(1)"), /unsafe navigation target/);

// Non-blocking HTTP send -> @ answer callback
routes["runtime:http_send"](["/api/verify", "POST", "sig", "verify:done"]);
await new Promise((ok) => setTimeout(ok, 10));
assert.deepEqual(delivered, [["verify:done", "200\nPOST /api/verify sig"]]);

console.log("[PASS] wasm-dom.mjs host routes, state, storage, navigation guard, async http_send");
