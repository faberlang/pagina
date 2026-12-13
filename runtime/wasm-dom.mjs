// Zero-dependency plain-JS browser host shim for Faber WebAssembly modules
// speaking the `call 'runtime:*'` / `@ answer` protocol.
//
// No TypeScript, no build step, no bundler required.

import { instantiateFaberAsync } from "./wasm-core.mjs";

function isSafeRelativeHref(raw) {
  if (typeof raw !== "string" || raw.length === 0) return false;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return false;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code < 0x21 || code > 0x7e) return false;
  }
  return true;
}

function parseBoolArg(raw) {
  const s = String(raw ?? "").toLowerCase();
  return s === "1" || s === "true" || s === "yes";
}

function extractEventPayload(el, ev, spec) {
  if (!spec) {
    if (ev && (ev.type === "input" || ev.type === "change")) {
      return String(el?.value ?? "");
    }
    return "";
  }
  if (spec === "value") {
    return String(el?.value ?? "");
  }
  if (spec.startsWith("literal:")) {
    return spec.slice("literal:".length);
  }
  if (spec.startsWith("attr:")) {
    const name = spec.slice("attr:".length);
    return el?.getAttribute?.(name) ?? "";
  }
  if (spec.startsWith("target-attr:")) {
    const name = spec.slice("target-attr:".length);
    const hit = ev?.target?.closest?.(`[${name}]`);
    return hit?.getAttribute?.(name) ?? "";
  }
  return spec;
}

export function createBrowserRoutes(root, answer, { win = globalThis.window, fetchImpl = globalThis.fetch } = {}) {
  const doc = root?.nodeType === 9 ? root : root?.ownerDocument ?? globalThis.document;
  const nodes = new Map();
  let nextHandle = 1;

  const intState = new Map();
  const textState = new Map();

  function registerNode(el) {
    if (!el) return 0;
    const id = nextHandle++;
    nodes.set(id, el);
    return id;
  }

  function resolveTarget(target) {
    if (typeof target === "number") {
      return nodes.get(target) ?? null;
    }
    const raw = String(target ?? "");
    if (/^\d+$/.test(raw)) {
      return nodes.get(Number(raw)) ?? null;
    }
    if (raw === ":root") return doc?.documentElement ?? null;
    if (raw === ":body") return doc?.body ?? null;
    return root?.querySelector?.(raw) ?? null;
  }

  function attachListener(el, eventName, route, payloadSpec) {
    if (!el || !eventName || !route) return;
    el.addEventListener(eventName, (ev) => {
      if (ev?.type === "submit") ev.preventDefault?.();
      const payload = extractEventPayload(el, ev, payloadSpec);
      answer(route, payload);
    });
  }

  return {
    // --- DOM queries ---
    "runtime:dom_document_element": () => registerNode(doc?.documentElement ?? null),
    "runtime:dom_body": () => registerNode(doc?.body ?? null),
    "runtime:dom_query": (selector) => registerNode(root?.querySelector?.(String(selector ?? "")) ?? null),
    "runtime:dom_query_in": ([parentTarget, selector]) => {
      const parent = resolveTarget(parentTarget);
      return registerNode(parent?.querySelector?.(String(selector ?? "")) ?? null);
    },
    "runtime:dom_all": (selector) => {
      const list = root?.querySelectorAll?.(String(selector ?? "")) ?? [];
      return Array.from(list, (el) => registerNode(el));
    },
    "runtime:dom_all_in": ([parentTarget, selector]) => {
      const parent = resolveTarget(parentTarget);
      const list = parent?.querySelectorAll?.(String(selector ?? "")) ?? [];
      return Array.from(list, (el) => registerNode(el));
    },

    // --- DOM reads & mutations ---
    "runtime:dom_text_get": (target) => resolveTarget(target)?.textContent ?? "",
    "runtime:dom_text_set": ([target, value]) => {
      const el = resolveTarget(target);
      if (el) el.textContent = String(value ?? "");
    },
    "runtime:dom_attr_get": ([target, name]) => {
      const el = resolveTarget(target);
      return el?.getAttribute?.(String(name ?? "")) ?? "";
    },
    "runtime:dom_attr_set": ([target, name, value]) => {
      const el = resolveTarget(target);
      if (el) el.setAttribute(String(name ?? ""), String(value ?? ""));
    },
    "runtime:dom_attr_remove": ([target, name]) => {
      const el = resolveTarget(target);
      if (el) el.removeAttribute(String(name ?? ""));
    },
    "runtime:dom_class_add": ([target, cls]) => {
      resolveTarget(target)?.classList?.add(String(cls ?? ""));
    },
    "runtime:dom_class_remove": ([target, cls]) => {
      resolveTarget(target)?.classList?.remove(String(cls ?? ""));
    },
    "runtime:dom_class_toggle": ([target, cls]) => {
      const el = resolveTarget(target);
      return el?.classList ? Boolean(el.classList.toggle(String(cls ?? ""))) : false;
    },
    "runtime:dom_class_has": ([target, cls]) => {
      const el = resolveTarget(target);
      return el?.classList ? Boolean(el.classList.contains(String(cls ?? ""))) : false;
    },
    "runtime:dom_hidden_set": ([target, hidden]) => {
      const el = resolveTarget(target);
      if (el) el.hidden = parseBoolArg(hidden);
    },
    "runtime:dom_disabled_set": ([target, disabled]) => {
      const el = resolveTarget(target);
      if (el) el.disabled = parseBoolArg(disabled);
    },
    "runtime:dom_input_value": (target) => String(resolveTarget(target)?.value ?? ""),
    "runtime:dom_value_set": ([target, value]) => {
      const el = resolveTarget(target);
      if (el) el.value = String(value ?? "");
    },
    "runtime:dom_style_set": ([target, prop, value]) => {
      const el = resolveTarget(target);
      if (el?.style) el.style.setProperty(String(prop ?? ""), String(value ?? ""));
    },

    // --- DOM events -> Wasm @ answer routes ---
    "runtime:dom_listen": ([target, eventName, route, payloadSpec]) => {
      attachListener(resolveTarget(target), String(eventName ?? ""), String(route ?? ""), payloadSpec ? String(payloadSpec) : "");
    },
    "runtime:dom_listen_all": ([selector, eventName, route, payloadSpec]) => {
      const list = root?.querySelectorAll?.(String(selector ?? "")) ?? [];
      for (const el of list) {
        attachListener(el, String(eventName ?? ""), String(route ?? ""), payloadSpec ? String(payloadSpec) : "");
      }
    },

    // --- Navigation & storage ---
    "runtime:dom_navigate": (href) => {
      const path = String(href ?? "");
      if (!isSafeRelativeHref(path)) {
        throw new Error(`unsafe navigation target rejected: ${path}`);
      }
      if (win?.location) {
        win.location.assign(path);
      }
    },
    "runtime:dom_location_path": () => String(win?.location?.pathname ?? "/"),
    "runtime:storage_get": (key) => {
      try {
        return win?.localStorage?.getItem(String(key ?? "")) ?? "";
      } catch {
        return "";
      }
    },
    "runtime:storage_set": ([key, value]) => {
      try {
        win?.localStorage?.setItem(String(key ?? ""), String(value ?? ""));
      } catch {
        // Storage may be unavailable in restricted browsing contexts.
      }
    },

    // --- Ephemeral host state (replaces module-level mut globals) ---
    "runtime:state_get_int": (key) => intState.get(String(key ?? "")) ?? 0,
    "runtime:state_set_int": ([key, value]) => {
      intState.set(String(key ?? ""), Math.trunc(Number(value ?? 0)) || 0);
    },
    "runtime:state_get_text": (key) => textState.get(String(key ?? "")) ?? "",
    "runtime:state_set_text": ([key, value]) => {
      textState.set(String(key ?? ""), String(value ?? ""));
    },

    // --- Non-blocking HTTP fetch -> @ answer callback ---
    "runtime:http_send": ([url, method, body, doneRoute]) => {
      const m = String(method || "GET").toUpperCase();
      const targetUrl = String(url ?? "");
      const route = String(doneRoute ?? "");
      if (typeof fetchImpl !== "function") {
        Promise.resolve().then(() => answer(route, "0\nfetch unavailable"));
        return;
      }
      const init = {
        method: m,
        credentials: "same-origin",
        headers: m === "GET" || m === "HEAD" ? {} : { "content-type": "application/json" },
      };
      if (m !== "GET" && m !== "HEAD" && body !== undefined && body !== "") {
        init.body = String(body);
      }
      fetchImpl(targetUrl, init)
        .then(async (resp) => {
          const text = await resp.text();
          answer(route, `${resp.status}\n${text}`);
        })
        .catch((err) => {
          answer(route, `0\n${err?.message ?? String(err)}`);
        });
    },
  };
}

export async function bootWasmApp(wasmUrl, { root = globalThis.document, onDiagnostic = (l) => console.log(l) } = {}) {
  const response = await fetch(wasmUrl);
  if (!response.ok) {
    throw new Error(`failed to load ${wasmUrl}: HTTP ${response.status}`);
  }
  const inst = await instantiateFaberAsync(response, {
    onDiagnostic,
    routes: (answer) => createBrowserRoutes(root, answer),
  });
  const entry = inst.exports.main ?? inst.exports.incipit;
  if (typeof entry === "function") {
    entry();
  }
  return inst;
}

export { isSafeRelativeHref };
