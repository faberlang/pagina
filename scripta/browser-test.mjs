#!/usr/bin/env node
// pagina/scripta/browser-test.mjs — run a built browser app in headless Chrome and
// drive it with a test script. Node built-ins only (no npm install): a static
// server for the build output, Chrome over the DevTools protocol.
//
//   node scripta/browser-test.mjs <dist-dir> <page-path> <test-module>
//
// <dist-dir> is the browser product's `out` directory, served as the web root.
// <page-path> is the page under it (e.g. `pages/index.html`). <test-module>
// default-exports `async (page) => { … }`; `page` offers:
//
//   page.eval(expression)          evaluate a JS expression in the page; returns its value
//   page.click(selector)           dispatch a real mouse click at the element's centre
//   page.type(selector, text)      focus the element and insert text as typed input
//   page.press(selector, key)      dispatch keydown/keyup for a key (e.g. "Enter")
//   page.text(selector)            the element's textContent
//   page.waitFor(expression)       poll until the expression is truthy (5 s budget)
//   page.expect(actual, expected, label)
//
// Any page exception, console error, or failed module load fails the run.
// Chrome is CHROME_BIN, else the macOS app path, else google-chrome/chromium on PATH.
// CHROME_FLAGS adds launch flags (CI on Ubuntu passes --no-sandbox).

import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const [distArg, pageArg, testArg] = process.argv.slice(2);
if (!distArg || !pageArg || !testArg) {
  console.error("usage: browser-test.mjs <dist-dir> <page-path> <test-module>");
  process.exit(2);
}
const root = resolve(distArg);
const testModule = (await import(pathToFileURL(resolve(testArg)).href)).default;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".wasm": "application/wasm",
};

const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = resolve(join(root, path));
  if (!(file === root || file.startsWith(root + sep)) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const port = server.address().port;

function chromePath() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (existsSync(mac)) return mac;
  return process.platform === "linux" ? "google-chrome" : "chromium";
}

const profile = mkdtempSync(join(tmpdir(), "pagina-chrome-"));
const chrome = spawn(
  chromePath(),
  [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    ...(process.env.CHROME_FLAGS ?? "").split(/\s+/).filter(Boolean),
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
let chromeStderr = "";
chrome.stderr.on("data", (chunk) => {
  chromeStderr = (chromeStderr + chunk).slice(-2000);
});

let exitCode = 1;
let ws;
try {
  // Chrome writes the chosen DevTools port to the profile once it is listening.
  const portFile = join(profile, "DevToolsActivePort");
  const deadline = Date.now() + 15000;
  while (!existsSync(portFile) || readFileSync(portFile, "utf8").split("\n").length < 2) {
    if (Date.now() > deadline) throw new Error(`Chrome did not start (no DevToolsActivePort)\n${chromeStderr}`);
    await new Promise((ok) => setTimeout(ok, 50));
  }
  const devtoolsPort = readFileSync(portFile, "utf8").split("\n")[0].trim();
  const targets = await (await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`)).json();
  const target = targets.find((t) => t.type === "page");
  if (!target) throw new Error("no page target in Chrome");

  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = () => fail(new Error("DevTools WebSocket failed"));
  });

  let nextId = 0;
  const pending = new Map();
  const problems = [];
  let loaded = null;
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id !== undefined && pending.has(msg.id)) {
      const { ok, fail } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) fail(new Error(`${msg.error.message}`));
      else ok(msg.result);
    } else if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params.exceptionDetails;
      problems.push(`page exception: ${d.exception?.description ?? d.text}`);
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      problems.push(`console.error: ${msg.params.args.map((a) => a.value ?? a.description).join(" ")}`);
    } else if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
      problems.push(`log: ${msg.params.entry.text} ${msg.params.entry.url ?? ""}`.trim());
    } else if (msg.method === "Page.loadEventFired" && loaded) {
      loaded();
    }
  };
  const send = (method, params = {}) =>
    new Promise((ok, fail) => {
      const id = ++nextId;
      pending.set(id, { ok, fail });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  const loadedPromise = new Promise((ok) => (loaded = ok));
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/${pageArg.replace(/^\//, "")}` });
  await loadedPromise;

  const checkProblems = () => {
    if (problems.length) throw new Error(problems.join("\n"));
  };
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`eval failed: ${expression}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const q = (selector) => JSON.stringify(selector);
  const page = {
    eval: evaluate,
    async waitFor(expression, label = expression) {
      const end = Date.now() + 5000;
      for (;;) {
        checkProblems();
        if (await evaluate(`Boolean(${expression})`)) return;
        if (Date.now() > end) throw new Error(`timed out waiting for: ${label}`);
        await new Promise((ok) => setTimeout(ok, 25));
      }
    },
    async click(selector) {
      await page.waitFor(`document.querySelector(${q(selector)})`, `element ${selector}`);
      const box = await evaluate(
        `(() => { const r = document.querySelector(${q(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
      );
      for (const type of ["mousePressed", "mouseReleased"]) {
        await send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: "left", clickCount: 1 });
      }
      checkProblems();
    },
    async type(selector, text) {
      await page.waitFor(`document.querySelector(${q(selector)})`, `element ${selector}`);
      await evaluate(`document.querySelector(${q(selector)}).focus()`);
      await send("Input.insertText", { text });
      checkProblems();
    },
    async press(selector, key) {
      await evaluate(`document.querySelector(${q(selector)}).focus()`);
      const code = key.length === 1 ? `Key${key.toUpperCase()}` : key;
      const vk = { Enter: 13, Escape: 27, Tab: 9 }[key] ?? key.toUpperCase().charCodeAt(0);
      for (const type of ["keyDown", "keyUp"]) {
        await send("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: vk });
      }
      checkProblems();
    },
    text: (selector) => evaluate(`document.querySelector(${q(selector)})?.textContent ?? null`),
    expect(actual, expected, label) {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
      }
      console.log(`ok: ${label}`);
    },
  };

  checkProblems();
  await testModule(page);
  checkProblems();
  console.log("browser-test: green");
  exitCode = 0;
} catch (err) {
  console.error(`browser-test: FAILED\n${err.message}`);
} finally {
  ws?.close();
  chrome.kill();
  server.close();
  await new Promise((ok) => setTimeout(ok, 200));
  rmSync(profile, { recursive: true, force: true });
}
process.exit(exitCode);
