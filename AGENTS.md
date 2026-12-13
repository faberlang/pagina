# Pagina Agent Instructions

Pagina is the public Faber web-page and UI library (`pagina:*` provider): typed
HTML/SVG views, fail-closed validation, deterministic HTML/CSS serialization,
and the browser DOM/Canvas2D seam.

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
| `runtime/` | TypeScript browser shims (`dom.ts`, `canvas2d.ts`) |
| `bindings/ts.toml` | Route-to-runtime-symbol binding table for `pagina:dom` and `pagina:canvas2d` |
| `locale/<id>/pack.toml` | Library-owned member fragments (`en`, `la`) for `pagina:pagina` |
| `apps/` | End-to-end browser apps (`apps/counter/`) built with `faber build` and tested in headless Chrome |
| `exempla/` | Runnable exempla exercising kernel, theme, validation, serializer, and catalog surfaces |
| `proof/` | Cross-package consumer proofs (`dom-export/`, `extension-forms/`, `locale-la/`, `benchmark/`) |
| `tests/` | TypeScript contract and runtime tests (`contract-test.ts`, `dom-runtime-test.ts`, `canvas2d-runtime-test.ts`) |
| `scripta/` | Verification scripts (`check-contract`, `check-src`, `check-consumer`, `check-locale-la`, `check-apps`, ...) |
| `docs/design/` | Design records (`browser-lifecycle.md`, `identity-hydration.md`, `theme-protocol.md`) |

## Verification

Run the CI gate scripts from the repository root (`LIBRARY_HOME` must point to the parent directory that contains `pagina/`):

```bash
./scripta/check-contract
LIBRARY_HOME=.. ./scripta/check-src
LIBRARY_HOME=.. ./scripta/check-consumer
FABER_LIBRARY_HOME=.. ./scripta/check-locale-la
LIBRARY_HOME=.. ./scripta/check-apps                     # check only
LIBRARY_HOME=.. PAGINA_BROWSER=1 ./scripta/check-apps    # build + headless Chrome
```

## Public Repo Boundary

This repository is public. Never include private paths, machine hostnames,
internal compiler-crate references, or private orchestration details in commits,
PRs, issues, or docs.
