#!/usr/bin/env node
// Unit tests for runtime/wasm-dom.mjs (DOM subtree routes, JSON extraction, state, fetch, guards).
import assert from "node:assert/strict";
import { createBrowserRoutes, isSafeRelativeHref, isSafeTagName } from "../runtime/wasm-dom.mjs";

// 1. Navigation & element tag safety guards
assert.equal(isSafeRelativeHref("/runs/run-1"), true);
assert.equal(isSafeRelativeHref("/runs?q=abc&tab=1"), true);
assert.equal(isSafeRelativeHref("//evil.example/x"), false);
assert.equal(isSafeRelativeHref("https://evil.example/"), false);
assert.equal(isSafeRelativeHref("javascript:alert(1)"), false);
assert.equal(isSafeRelativeHref("/\t/evil.example"), false);
assert.equal(isSafeRelativeHref("/a\\b"), false);
assert.equal(isSafeRelativeHref(""), false);

assert.equal(isSafeTagName("div"), true);
assert.equal(isSafeTagName("li"), true);
assert.equal(isSafeTagName("h2"), true);
assert.equal(isSafeTagName("custom-card"), true);
assert.equal(isSafeTagName("script"), false);
assert.equal(isSafeTagName("SCRIPT"), false);
assert.equal(isSafeTagName("iframe"), false);
assert.equal(isSafeTagName("style"), false);
assert.equal(isSafeTagName("object"), false);
assert.equal(isSafeTagName("embed"), false);
assert.equal(isSafeTagName("link"), false);
assert.equal(isSafeTagName("meta"), false);
assert.equal(isSafeTagName("base"), false);
assert.equal(isSafeTagName("template"), false);
assert.equal(isSafeTagName("foreignobject"), false);
assert.equal(isSafeTagName("div onclick=x"), false);
assert.equal(isSafeTagName("123"), false);
assert.equal(isSafeTagName(""), false);

// 2. Lightweight mock DOM tree for subtree creation, append, remove, replaceChildren
function makeMockNode(tagName) {
  const attributes = new Map();
  const node = {
    tagName: tagName.toLowerCase(),
    textContent: "",
    className: "",
    children: [],
    parentNode: null,
    get firstChild() {
      return this.children[0] ?? null;
    },
    getAttribute(name) {
      return attributes.has(name) ? attributes.get(name) : null;
    },
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    removeAttribute(name) {
      attributes.delete(name);
    },
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) {
        this.children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    },
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
    },
    replaceChildren(...next) {
      for (const old of [...this.children]) this.removeChild(old);
      for (const child of next) this.appendChild(child);
    },
  };
  return node;
}

const listEl = makeMockNode("ul");
const htmlBox = Object.assign(makeMockNode("div"), { hidden: false });
const svgIcon = makeMockNode("svg");
const mockDoc = {
  nodeType: 9,
  documentElement: makeMockNode("html"),
  body: makeMockNode("body"),
  createElement: (tag) => makeMockNode(tag),
  querySelector: (sel) => {
    if (sel === ".items") return listEl;
    if (sel === ".items li") return listEl.children[0] ?? null;
    if (sel === ".html-box") return htmlBox;
    if (sel === ".svg-icon") return svgIcon;
    return null;
  },
};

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

const routes = createBrowserRoutes(mockDoc, (route, payload) => delivered.push([route, payload]), {
  win: mockWin,
  fetchImpl: mockFetch,
});

// 3. DOM subtree creation, append, replace_children, remove, and tag safety
const h1 = routes["runtime:dom_create"](["li", "alpha", "row"]);
const h2 = routes["runtime:dom_create"](["li", "beta", "row active"]);
assert.ok(h1 > 0 && h2 > h1);
assert.throws(() => routes["runtime:dom_create"](["script", "alert(1)"]), /unsafe element tag/);
assert.throws(() => routes["runtime:dom_create"]("iframe"), /unsafe element tag/);

routes["runtime:dom_append"]([".items", String(h1)]);
routes["runtime:dom_append"]([".items", String(h2)]);
assert.deepEqual(
  listEl.children.map((c) => [c.tagName, c.textContent, c.className]),
  [
    ["li", "alpha", "row"],
    ["li", "beta", "row active"],
  ],
);

// Replace children with a new pair
const h3 = routes["runtime:dom_create"](["li", "gamma"]);
routes["runtime:dom_replace_children"]([".items", String(h2), String(h3)]);
assert.deepEqual(
  listEl.children.map((c) => c.textContent),
  ["beta", "gamma"],
);

// Remove one child and confirm all handle aliases are dropped
const h2Alias = routes["runtime:dom_query"](".items li");
assert.ok(h2Alias > 0 && h2Alias !== h2);
routes["runtime:dom_remove"](String(h2));
assert.deepEqual(
  listEl.children.map((c) => c.textContent),
  ["gamma"],
);
assert.equal(routes["runtime:dom_text_get"](String(h2)), "");
assert.equal(routes["runtime:dom_text_get"](String(h2Alias)), "");

// Clear all children via single-element replace_children
routes["runtime:dom_replace_children"]([".items"]);
assert.equal(listEl.children.length, 0);

// 3b. dom_hidden_set toggles IDL hidden on HTML elements and attribute on SVG elements
routes["runtime:dom_hidden_set"]([".html-box", "true"]);
assert.equal(htmlBox.hidden, true);
assert.equal(htmlBox.getAttribute("hidden"), null);
routes["runtime:dom_hidden_set"]([".html-box", "false"]);
assert.equal(htmlBox.hidden, false);

routes["runtime:dom_hidden_set"]([".svg-icon", "true"]);
assert.equal(svgIcon.getAttribute("hidden"), "");
assert.equal("hidden" in svgIcon, false);
routes["runtime:dom_hidden_set"]([".svg-icon", "false"]);
assert.equal(svgIcon.getAttribute("hidden"), null);

// 4. JSON extraction routes (nested objects, arrays, missing paths, prototype safety, bad JSON)
const sample = JSON.stringify({
  title: "Fleet",
  ok: true,
  count: 2,
  empty: null,
  items: [
    { id: "a1", name: "Alpha", score: 10 },
    { id: "b2", name: "Beta", score: 25 },
  ],
});

assert.equal(routes["runtime:json_get"]([sample, "title"]), "Fleet");
assert.equal(routes["runtime:json_get"]([sample, "ok"]), "true");
assert.equal(routes["runtime:json_get"]([sample, "count"]), "2");
assert.equal(routes["runtime:json_get"]([sample, "items.0.name"]), "Alpha");
assert.equal(routes["runtime:json_get"]([sample, "items.1.score"]), "25");
assert.equal(routes["runtime:json_get"]([sample, "items.0"]), '{"id":"a1","name":"Alpha","score":10}');
assert.equal(routes["runtime:json_get"]([sample, "empty"]), "");
assert.equal(routes["runtime:json_get"]([sample, "items.9.name"]), "");
assert.equal(routes["runtime:json_get"]([sample, "missing.path"]), "");
assert.equal(routes["runtime:json_get"]([sample, "__proto__"]), "");
assert.equal(routes["runtime:json_get"]([sample, "constructor"]), "");
assert.equal(routes["runtime:json_get"]([sample, "toString"]), "");
assert.equal(routes["runtime:json_get"](["not-json", "title"]), "");

assert.equal(routes["runtime:json_len"]([sample, "items"]), 2);
assert.equal(routes["runtime:json_len"]([sample, "items.0"]), 3);
assert.equal(routes["runtime:json_len"]([sample, ""]), 5);
assert.equal(routes["runtime:json_len"]([sample, "title"]), 0);
assert.equal(routes["runtime:json_len"]([sample, "missing"]), 0);
assert.equal(routes["runtime:json_len"](["{bad", "items"]), 0);

assert.equal(routes["runtime:json_has"]([sample, "title"]), true);
assert.equal(routes["runtime:json_has"]([sample, "items.1.id"]), true);
assert.equal(routes["runtime:json_has"]([sample, "empty"]), false);
assert.equal(routes["runtime:json_has"]([sample, "items.5"]), false);
assert.equal(routes["runtime:json_has"]([sample, "constructor"]), false);
assert.equal(routes["runtime:json_has"](["{bad", "title"]), false);

// 5. State, storage, navigation, and async http_send -> answer
assert.equal(routes["runtime:state_get_int"]("count"), 0);
routes["runtime:state_set_int"](["count", "7"]);
assert.equal(routes["runtime:state_get_int"]("count"), 7);
routes["runtime:state_set_text"](["tab", "logs"]);
assert.equal(routes["runtime:state_get_text"]("tab"), "logs");

routes["runtime:storage_set"](["theme", "dark"]);
assert.equal(routes["runtime:storage_get"]("theme"), "dark");
assert.equal(routes["runtime:dom_location_path"](), "/runs");

routes["runtime:dom_navigate"]("/runs/run-1");
assert.deepEqual(assigned, ["/runs/run-1"]);
assert.throws(() => routes["runtime:dom_navigate"]("//evil.example"), /unsafe navigation target/);
assert.throws(() => routes["runtime:dom_navigate"]("javascript:alert(1)"), /unsafe navigation target/);

routes["runtime:http_send"](["/api/verify", "POST", "sig", "verify:done"]);
await new Promise((ok) => setTimeout(ok, 10));
assert.deepEqual(delivered, [["verify:done", "200\nPOST /api/verify sig"]]);

console.log("[PASS] wasm-dom.mjs subtree ops, JSON extraction, tag/nav guards, state, storage, async http_send");
