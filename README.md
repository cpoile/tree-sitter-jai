# tree-sitter-jai

A structural Tree-sitter grammar for modern Jai (beta 0.3.x) with full
statement, declaration, type, directive, and operator-precedence ASTs, local
syntax-error recovery, and fast full and incremental parsing.

Companion Emacs mode: [cpoile/jai-ts-mode](https://github.com/cpoile/jai-ts-mode).

## Overview

- Covers modern Jai syntax: declarations, operator overloads, dotless struct
  and array literals, tagged unions, `#overlay`, filtered `using`, first-class
  `Scope` directives, `defer,scope`, `push_context,defer_pop`, `return,invoker`,
  `#if` / `#ifx` / `#insert` / `#run` / `#code` / `#asm`, and split identifiers.
- Produces structured `binary_expression`, `unary_expression`, `cast_expression`,
  `range_expression`, `ifx_expression`, `quick_lambda`, `call_expression`,
  `member_expression`, and `index_expression` nodes with real operator
  precedence. Invalid syntax (such as `bad := + ;`) produces a local error
  while allowing following declarations to recover.
- `src/scanner.c` is stateless and handles nested block comments, `#string`
  heredocs, trailing-dot floats (`1.` vs `1..5`), and `#directive` dispatch.
  A `#string` header can contain nested block comments before the delimiter,
  as in `#string /* jai */ DONE`. Comment markers in the body are literal text.
- See `queries/highlights.scm`, `queries/indents.scm`, and `queries/context.scm`
  for query examples.

## Build and test

Generated sources are checked in (Tree-sitter CLI 0.26.13, ABI 15). After
editing `grammar.js`, run `tree-sitter generate` and commit `src/` with it.

```sh
tree-sitter test --rebuild
python3 test/check-conditionals.py
JAI_HOME=/path/to/jai sh test/check-distribution.sh
```

The conditional check uses Python 3 and the Tree-sitter CLI to verify branch
and case ownership in 154 generated trees. Pass additional source directories
to `check-distribution.sh` to check projects alongside the SDK. Both checks
parse source without invoking the Jai compiler.

Build and install the shared library for Emacs on macOS (on Linux, use
`-shared -fPIC` and `.so`):

```sh
dest="$HOME/.emacs.d/tree-sitter"
mkdir -p "$dest"
cc -O2 -dynamiclib -Isrc src/parser.c src/scanner.c -o "$dest/libtree-sitter-jai.dylib"
```

## Benchmarks

`test/benchmark.c` and `test/compare.py` time in-memory full parses and midpoint
single-character incremental edits (`VERIFY=1` checks that every incremental
reparse matches a fresh parse):

```sh
cc -O2 -Isrc test/benchmark.c src/parser.c src/scanner.c \
  $(pkg-config --cflags --libs tree-sitter) -o bench_jai
find "$JAI_HOME/how_to" "$JAI_HOME/examples" "$JAI_HOME/modules" -name '*.jai' \
  | VERIFY=1 ./bench_jai > run1.txt
```

Interleaved 3-pass medians across the Jai beta 0.3 distribution (712 `.jai`
files; 657 comparable across all three revisions, `cc -O2` on macOS arm64):

| Revision | Library | Errors | Full p50 / p95 / total | Edit p50 / p95 / total |
| --- | ---: | ---: | ---: | ---: |
| Legacy (`39294a9`) | 14.7 MB | 29 / 712 | 0.662 / 8.276 / 1336.6 ms | 0.105 / 2.038 / 334.6 ms |
| Editor rewrite (`b5bd675`) | 0.3 MB | 0 / 712* | 0.516 / 5.818 / 1080.0 ms | 0.335 / 4.851 / 861.5 ms |
| Structural rewrite (`e316db1`) | 4.1 MB | 0 / 712 | **0.231 / 2.003 / 384.9 ms** | **0.032 / 0.270 / 58.3 ms** |

\*`b5bd675` flattened expressions and silently accepted invalid syntax.
The structural rewrite parsed all 712 distribution files with 0 errors
and 0 `VERIFY=1` mismatches.
