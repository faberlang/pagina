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

// Remove one child and confirm all handle aliases are dropped and cannot reinsert
const h2Alias = routes["runtime:dom_query"](".items li");
assert.ok(h2Alias > 0 && h2Alias !== h2);
routes["runtime:dom_remove"](String(h2));
assert.deepEqual(
  listEl.children.map((c) => c.textContent),
  ["gamma"],
);
assert.equal(routes["runtime:dom_text_get"](String(h2)), "");
assert.equal(routes["runtime:dom_text_get"](String(h2Alias)), "");
routes["runtime:dom_append"]([".items", String(h2Alias)]);
assert.deepEqual(
  listEl.children.map((c) => c.textContent),
  ["gamma"],
);

// Registering the same element twice via queries: removing by one drops the other
const q1 = routes["runtime:dom_query"](".items li");
const q2 = routes["runtime:dom_query"](".items li");
assert.ok(q1 > 0 && q2 > 0 && q1 !== q2);
routes["runtime:dom_remove"](String(q1));
assert.equal(listEl.children.length, 0);
assert.equal(routes["runtime:dom_text_get"](String(q1)), "");
assert.equal(routes["runtime:dom_text_get"](String(q2)), "");
assert.equal(routes["runtime:dom_text_get"](String(h3)), "");
routes["runtime:dom_append"]([".items", String(q2)]);
routes["runtime:dom_append"]([".items", String(h3)]);
assert.equal(listEl.children.length, 0);

// Removing an element via CSS selector evicts previously registered handles and descendants
const hList = routes["runtime:dom_query"](".items");
routes["runtime:dom_attr_set"]([String(hList), "data-list", "ok"]);
const hCard = routes["runtime:dom_create"](["li", "", "card"]);
const hCardLabel = routes["runtime:dom_create"](["span", "delta"]);
const hSibling = routes["runtime:dom_create"](["li", "keep"]);
routes["runtime:dom_append"]([String(hCard), String(hCardLabel)]);
routes["runtime:dom_append"]([".items", String(hCard)]);
routes["runtime:dom_append"]([".items", String(hSibling)]);
const hCardQuery = routes["runtime:dom_query"](".items li");
assert.ok(hCardQuery > 0 && hCardQuery !== hCard);
routes["runtime:dom_remove"](".items li");
assert.deepEqual(
  listEl.children.map((c) => c.textContent),
  ["keep"],
);
assert.equal(routes["runtime:dom_text_get"](String(hCard)), "");
assert.equal(routes["runtime:dom_text_get"](String(hCardQuery)), "");
assert.equal(routes["runtime:dom_text_get"](String(hCardLabel)), "");
assert.equal(routes["runtime:dom_text_get"](String(hSibling)), "keep");
assert.equal(routes["runtime:dom_attr_get"]([String(hList), "data-list"]), "ok");
routes["runtime:dom_append"]([".items", String(hCard)]);
routes["runtime:dom_append"]([".items", String(hCardQuery)]);
routes["runtime:dom_append"]([".items", String(hCardLabel)]);
assert.deepEqual(
  listEl.children.map((c) => c.textContent),
  ["keep"],
);

// Removing an element with a native-like .contains() method evicts descendants via contains()
const hContainer = routes["runtime:dom_create"](["div", "", "box"]);
const hInner = routes["runtime:dom_create"](["span", "inside"]);
routes["runtime:dom_append"]([String(hContainer), String(hInner)]);
routes["runtime:dom_append"]([".items", String(hContainer)]);
const boxNode = listEl.children[1];
boxNode.contains = (target) => target === boxNode || boxNode.children.includes(target);
routes["runtime:dom_remove"](String(hContainer));
assert.equal(routes["runtime:dom_text_get"](String(hContainer)), "");
assert.equal(routes["runtime:dom_text_get"](String(hInner)), "");
assert.equal(routes["runtime:dom_text_get"](String(hSibling)), "keep");

// Clear all children via single-element replace_children
routes["runtime:dom_replace_children"]([".items"]);
assert.equal(listEl.children.length, 0);

// Replacing children evicts dropped child, descendant, and query alias; retained handles stay live
const hKeep = routes["runtime:dom_create"](["li", "keep2"]);
const hKeepDesc = routes["runtime:dom_create"](["span", "keepdesc"]);
routes["runtime:dom_append"]([String(hKeep), String(hKeepDesc)]);
const hDrop = routes["runtime:dom_create"](["li", "dropme"]);
const hDropDesc = routes["runtime:dom_create"](["span", "dropdesc"]);
routes["runtime:dom_append"]([String(hDrop), String(hDropDesc)]);
routes["runtime:dom_append"]([".items", String(hDrop)]);
routes["runtime:dom_append"]([".items", String(hKeep)]);
const hDropAlias = routes["runtime:dom_query"](".items li");
assert.ok(hDropAlias > 0 && hDropAlias !== hDrop);
assert.equal(routes["runtime:dom_text_get"](String(hDropAlias)), "dropme");
routes["runtime:dom_replace_children"]([".items", String(hKeep)]);
assert.deepEqual(
  listEl.children.map((c) => c.textContent),
  ["keep2"],
);
assert.equal(routes["runtime:dom_text_get"](String(hDrop)), "");
assert.equal(routes["runtime:dom_text_get"](String(hDropAlias)), "");
assert.equal(routes["runtime:dom_text_get"](String(hDropDesc)), "");
assert.equal(routes["runtime:dom_text_get"](String(hKeep)), "keep2");
assert.equal(routes["runtime:dom_text_get"](String(hKeepDesc)), "keepdesc");
assert.equal(routes["runtime:dom_attr_get"]([String(hList), "data-list"]), "ok");
routes["runtime:dom_append"]([".items", String(hDrop)]);
routes["runtime:dom_append"]([".items", String(hDropAlias)]);
routes["runtime:dom_append"]([".items", String(hDropDesc)]);
assert.deepEqual(
  listEl.children.map((c) => c.textContent),
  ["keep2"],
);
// Retained child's original handle still works for later removal
routes["runtime:dom_remove"](String(hKeep));
assert.equal(listEl.children.length, 0);
assert.equal(routes["runtime:dom_text_get"](String(hKeep)), "");
assert.equal(routes["runtime:dom_text_get"](String(hKeepDesc)), "");

// dom_clear (empty replace_children) evicts dropped child, descendant, and alias
const hClear = routes["runtime:dom_create"](["li", "clearme"]);
const hClearDesc = routes["runtime:dom_create"](["span", "cleardesc"]);
routes["runtime:dom_append"]([String(hClear), String(hClearDesc)]);
routes["runtime:dom_append"]([".items", String(hClear)]);
const hClearAlias = routes["runtime:dom_query"](".items li");
assert.ok(hClearAlias > 0 && hClearAlias !== hClear);
routes["runtime:dom_replace_children"]([".items"]);
assert.equal(listEl.children.length, 0);
assert.equal(routes["runtime:dom_text_get"](String(hClear)), "");
assert.equal(routes["runtime:dom_text_get"](String(hClearAlias)), "");
assert.equal(routes["runtime:dom_text_get"](String(hClearDesc)), "");
routes["runtime:dom_append"]([".items", String(hClear)]);
routes["runtime:dom_append"]([".items", String(hClearAlias)]);
routes["runtime:dom_append"]([".items", String(hClearDesc)]);
assert.equal(listEl.children.length, 0);

// Fallback path (parent without replaceChildren) evicts dropped handles the same way
const hFallbackBox = routes["runtime:dom_create"](["div", "", "fbox"]);
routes["runtime:dom_attr_set"]([String(hFallbackBox), "data-fbox", "ok"]);
const hFbDrop = routes["runtime:dom_create"](["li", "fb-drop"]);
const hFbDropDesc = routes["runtime:dom_create"](["span", "fb-desc"]);
routes["runtime:dom_append"]([String(hFbDrop), String(hFbDropDesc)]);
const hFbKeep = routes["runtime:dom_create"](["li", "fb-keep"]);
routes["runtime:dom_append"]([String(hFallbackBox), String(hFbDrop)]);
routes["runtime:dom_append"]([String(hFallbackBox), String(hFbKeep)]);
routes["runtime:dom_append"]([".items", String(hFallbackBox)]);
const fbBoxNode = listEl.children[listEl.children.length - 1];
assert.equal(fbBoxNode.children.length, 2);
delete fbBoxNode.replaceChildren;
assert.equal(typeof fbBoxNode.replaceChildren, "undefined");
routes["runtime:dom_replace_children"]([String(hFallbackBox), String(hFbKeep)]);
assert.deepEqual(
  fbBoxNode.children.map((c) => c.textContent),
  ["fb-keep"],
);
assert.equal(routes["runtime:dom_text_get"](String(hFbDrop)), "");
assert.equal(routes["runtime:dom_text_get"](String(hFbDropDesc)), "");
assert.equal(routes["runtime:dom_text_get"](String(hFbKeep)), "fb-keep");
assert.equal(routes["runtime:dom_attr_get"]([String(hFallbackBox), "data-fbox"]), "ok");
routes["runtime:dom_append"]([String(hFallbackBox), String(hFbDrop)]);
routes["runtime:dom_append"]([String(hFallbackBox), String(hFbDropDesc)]);
assert.deepEqual(
  fbBoxNode.children.map((c) => c.textContent),
  ["fb-keep"],
);
routes["runtime:dom_remove"](String(hFallbackBox));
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
