# Pagina Agent Instructions

Pagina is the public Faber web-page and UI library (`pagina:*` provider): typed
HTML/SVG views, fail-closed validation, deterministic HTML/CSS serialization,
target-neutral routing/cookie/form helpers, the TypeScript browser DOM/Canvas2D
seam, and the zero-TypeScript WebAssembly 1.0 browser runtime.

## Layout

| Path | Role |
| --- | --- |
| `faber.toml` | Package `pagina`, provider `pagina`, `src/` source root, `targets = ["ts"]`, TS host bindings at `bindings/ts.toml` |
| `src/pagina.fab` | Kernel (`pagina:pagina`): `View`, elements, text, themes, tokens, styles, `assemble`, `html_view`, `css`, `Action` |
| `src/validate.fab` | Lexical and namespace validation (`pagina:validate`) |
| `src/browser.fab` | Mount, show, update, and dispose lifecycle over `pagina:dom` (`pagina:browser`) |
| `src/reference.fab` | Reference UI component catalog (`pagina:reference`) |
| `src/dom.fab` | Browser DOM contracts and runtime binding surface (`pagina:dom`) |
| `src/canvas2d.fab` | Canvas2D drawing-surface contract (`pagina:canvas2d`) |
| `src/web.fab` | `WebController` annotation contract for browser-app entry points (`pagina:web`) |
| `src/route.fab` | Target-neutral path matching, cookie parsing/formatting, open-redirect-safe path validation, same-origin CSRF checks, and form decoding (`pagina:route`) |
| `src/wasm.fab` | Zero-TypeScript WebAssembly 1.0 browser facade lowering to `call 'runtime:*'` for DOM queries/mutations/subtrees, `@ answer` events, navigation, storage, ephemeral state, HTTP fetch, and JSON paths (`pagina:wasm`) |
| `runtime/` | TypeScript browser shims (`dom.ts`, `canvas2d.ts`) and zero-dependency JS WebAssembly host shims (`wasm-core.mjs`, `wasm-dom.mjs`) |
| `bindings/ts.toml` | Route-to-runtime-symbol binding table for `pagina:dom` and `pagina:canvas2d` |
| `locale/<id>/pack.toml` | Library-owned member fragments (`en`, `la`) for `pagina:pagina` |
| `apps/` | Browser apps: TypeScript `apps/counter/` (`faber build` + Chrome) and zero-TS WebAssembly `apps/counter-wasm/`, `apps/list-wasm/` |
| `exempla/` | Runnable exempla exercising kernel, theme, validation, serializer, routing, browser, and catalog surfaces |
| `proof/` | Cross-package consumer proofs (`dom-export/`, `extension-forms/`, `locale-la/`, `benchmark/`) |
| `tests/` | TS contract/runtime tests (`contract-test.ts`, `dom-runtime-test.ts`, `canvas2d-runtime-test.ts`), routing CSRF tests (`route-origin-test.fab`), and Wasm runtime/mock tests (`wasm-dom.test.mjs`, `wasm-apps-mock.test.mjs`) |
| `scripta/` | Verification scripts (`check-contract`, `check-src`, `check-consumer`, `check-locale-la`, `check-apps`, `check-wasm`, plus harness/proof checks `check-compile`, `check-determinism`, `check-dom-export`, `check-exempla`, `check-forms-interactive`, `check-forms-proof`, `check-mount`, `check-reference`, and `browser-test.mjs`) |
| `docs/design/` | Design records (`browser-lifecycle.md`, `identity-hydration.md`, `theme-protocol.md`) |

## Verification

Run the CI gate scripts from the repository root. `check-src`, `check-consumer`,
`check-apps`, and `check-wasm` use `LIBRARY_HOME` (defaulting to the checkout's
parent directory; `check-src` and `check-consumer` require the checkout directory
to be named `pagina`), while `check-locale-la` uses `FABER_LIBRARY_HOME`:

```bash
./scripta/check-contract
LIBRARY_HOME=.. ./scripta/check-src
LIBRARY_HOME=.. ./scripta/check-consumer
FABER_LIBRARY_HOME=.. ./scripta/check-locale-la
LIBRARY_HOME=.. ./scripta/check-apps                     # check only
LIBRARY_HOME=.. PAGINA_BROWSER=1 ./scripta/check-apps    # build + headless Chrome
LIBRARY_HOME=.. ./scripta/check-wasm                     # check + Node unit/mock tests (+ .wasm parity if FABER_EMIT_WASM_BIN or faber-emit-wasm on PATH)
LIBRARY_HOME=.. PAGINA_BROWSER=1 ./scripta/check-wasm    # also drive counter-wasm & list-wasm in headless Chrome
```

## Public Repo Boundary

This repository is public. Never include private paths, machine hostnames,
internal compiler-crate references, or private orchestration details in commits,
PRs, issues, or docs.
