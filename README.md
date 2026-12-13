# Pagina — the Faber UI and View Library

**Pagina** (Latin: "page") is Faber's UI/view library. It provides typed
HTML and SVG view values, fail-closed validation, deterministic HTML and CSS
serialization, and the browser seam that mounts a view into a page.

> **Experimental.** Like Faber itself, this library is experimental until
> Faber 2; APIs change without notice.

## Modules

| Import | Role |
| --- | --- |
| `pagina:pagina` | Kernel: `View`, elements, text, themes, tokens, style bundles, `assemble`, `html_view`, `css` |
| `pagina:validate` | Lexical and namespace checks run at the serializer boundary; invalid markup is rejected, never emitted |
| `pagina:reference` | Reference component catalog (layout, typography, panel, badge, metric, table, button, field) |
| `pagina:browser` | Mount, update and dispose lifecycle over the `pagina:dom` seam |
| `pagina:dom` | Browser DOM contracts and runtime binding surface |
| `pagina:canvas2d` | Canvas2D drawing-surface contract |
| `pagina:web` | `WebController` annotation for browser-app entry points |

Views are plain typed values with explicit identity; there is no raw-markup
escape in the ordinary path. Design records are in [`docs/design/`](docs/design/):
[browser lifecycle](docs/design/browser-lifecycle.md),
[identity and hydration](docs/design/identity-hydration.md),
[theme protocol](docs/design/theme-protocol.md).

## Example

```fab
import from "norma:console"
import from "pagina:pagina"

main {
    let _ page ← pagina.element_view(pagina.html_space(), "p", [pagina.text_view("hello")])
    console.out ⇇ "§\n"(pagina.html_view(page) coalesce "")
}
```

This prints `<p>hello</p>`. More programs are in [`exempla/`](exempla/).

## Using it

Package installation is not yet available in the public toolchain: `faber`
never installs packages. Install `faber` from the
[release page](https://github.com/faberlang/releases/releases/latest) (docs at
[faberlang.dev](https://faberlang.dev)), clone this repository, and pass the
directory that holds it as the library home (`--library-home <DIR>`, or
`[paths] library_home` in your `faber.toml`). `faber` then resolves `pagina:*`
from `<DIR>/pagina/src/`:

```bash
mkdir libs && git clone https://github.com/faberlang/pagina libs/pagina
faber doctor --library-home "$PWD/libs"      # library.pagina.availability should be faber-package
faber run --library-home "$PWD/libs" main.fab
```

Use an absolute library-home path. The browser modules (`pagina:dom`,
`pagina:canvas2d`) also need the TypeScript host runtime in [`runtime/`](runtime/),
bound through [`bindings/ts.toml`](bindings/ts.toml).

## Layout

```text
faber.toml     library provider metadata (provider `pagina`)
src/           public `pagina:*` Faber modules
exempla/       worked examples
apps/          browser apps built with pagina (built and driven in headless Chrome)
runtime/       TypeScript host runtime for pagina:dom and pagina:canvas2d
bindings/      host-binding manifest
locale/        library-owned locale member fragments
tests/         runtime contract tests
scripta/       source-library checks
docs/          design records
```

## Licence

Licensed under either of [Apache License, Version 2.0](LICENSE-APACHE) or
[MIT license](LICENSE-MIT) at your option.
