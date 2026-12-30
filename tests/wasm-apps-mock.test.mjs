#!/usr/bin/env node
// Fast no-Chrome tests driving the compiled counter.wasm and list.wasm modules
// directly in Node by mocking the `runtime:*` route handlers and invoking
// `@ answer` entry points via `inst.answer(...)`.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { instantiateFaber } from "../runtime/wasm-core.mjs";
import { createBrowserRoutes } from "../runtime/wasm-dom.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");

// 1. counter.wasm driven with pure mocked `runtime:*` route handlers
{
  const bytes = fs.readFileSync(path.join(ROOT, "apps/counter-wasm/public/counter.wasm"));
  const state = new Map();
  const domText = new Map();
  const listeners = [];

  const inst = instantiateFaber(bytes, {
    routes: {
      "runtime:state_get_int": (key) => state.get(key) ?? 0,
      "runtime:state_set_int": ([key, val]) => state.set(key, Number(val)),
      "runtime:dom_text_set": ([target, text]) => domText.set(target, text),
      "runtime:dom_listen": ([target, event, route]) => listeners.push([target, event, route]),
    },
  });

  (inst.exports.main ?? inst.exports.incipit)();
  assert.equal(domText.get(".count"), "0");
  assert.deepEqual(listeners, [
    ['[data-pagina="inc"]', "click", "counter:inc"],
    ['[data-pagina="dec"]', "click", "counter:dec"],
    ['[data-pagina="reset"]', "click", "counter:reset"],
  ]);

  inst.answer("counter:inc");
  inst.answer("counter:inc");
  inst.answer("counter:inc");
  assert.equal(domText.get(".count"), "3");

  inst.answer("counter:dec");
  assert.equal(domText.get(".count"), "2");

  inst.answer("counter:reset");
  assert.equal(domText.get(".count"), "0");
}

// 2. list.wasm driven in Node with createBrowserRoutes + mocked DOM and fetch (no Chrome)
{
  function makeMockNode(tagName) {
    return {
      tagName: tagName.toLowerCase(),
      textContent: "",
      className: "",
      children: [],
      parentNode: null,
      listeners: new Map(),
      get firstChild() {
        return this.children[0] ?? null;
      },
      addEventListener(event, fn) {
        this.listeners.set(event, fn);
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
  }

  const titleEl = makeMockNode("h1");
  const statusEl = makeMockNode("p");
  const itemsEl = makeMockNode("ul");
  const buttons = {
    '[data-pagina="add"]': makeMockNode("button"),
    '[data-pagina="drop"]': makeMockNode("button"),
    '[data-pagina="clear"]': makeMockNode("button"),
  };
  const mockDoc = {
    nodeType: 9,
    documentElement: makeMockNode("html"),
    body: makeMockNode("body"),
    createElement: (tag) => makeMockNode(tag),
    querySelector: (sel) => {
      if (sel === ".title") return titleEl;
      if (sel === ".status") return statusEl;
      if (sel === ".items") return itemsEl;
      if (sel === ".items li") return itemsEl.children[0] ?? null;
      return buttons[sel] ?? null;
    },
  };

  const minified = fs.readFileSync(path.join(ROOT, "apps/list-wasm/public/items.json"), "utf8");
  // Pretty-print so the body contains embedded newlines: regression coverage
  // for list-wasm truncating the HTTP body at its first line after the status.
  const payload = JSON.stringify(JSON.parse(minified), null, 2);
  assert.ok(payload.split("\n").length > 2, "pretty payload must span multiple lines");
  const mockFetch = async () => ({ status: 200, text: async () => payload });

  const bytes = fs.readFileSync(path.join(ROOT, "apps/list-wasm/public/list.wasm"));
  const inst = instantiateFaber(bytes, {
    routes: (answer) => createBrowserRoutes(mockDoc, answer, { fetchImpl: mockFetch }),
  });

  (inst.exports.main ?? inst.exports.incipit)();
  await new Promise((ok) => setTimeout(ok, 10));

  assert.equal(titleEl.textContent, "Tasks");
  assert.equal(statusEl.textContent, "loaded 3");
  assert.deepEqual(
    itemsEl.children.map((c) => c.textContent),
    ["Alpha [p0]", "Beta [p1]", "Gamma [plain]"],
  );

  inst.answer("list:add");
  assert.equal(statusEl.textContent, "added 4");
  assert.deepEqual(
    itemsEl.children.map((c) => c.textContent),
    ["Alpha [p0]", "Beta [p1]", "Gamma [plain]", "item-4 [new]"],
  );

  inst.answer("list:drop_first");
  assert.equal(statusEl.textContent, "dropped");
  assert.deepEqual(
    itemsEl.children.map((c) => c.textContent),
    ["Beta [p1]", "Gamma [plain]", "item-4 [new]"],
  );

  inst.answer("list:clear");
  assert.equal(statusEl.textContent, "cleared");
  assert.deepEqual(itemsEl.children, []);
}

console.log("[PASS] counter.wasm and list.wasm verified in Node via mocked runtime:* routes (no Chrome)");
