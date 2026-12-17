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
- See `queries/highlights.scm`, `queries/indents.scm`, and `queries/context.scm`
  for query examples.

## Build and test

Generated sources are checked in (Tree-sitter CLI 0.26.3, ABI 15). After
editing `grammar.js`, run `tree-sitter generate` and commit `src/` with it.

```sh
tree-sitter test
JAI_HOME="$HOME/Jai" sh test/check-distribution.sh
```

Install the shared library for Emacs on macOS (on Linux, use `-shared -fPIC`
and `.so`):

```sh
dest="$HOME/.emacs.d/tree-sitter"
mkdir -p "$dest"
cc -O2 -dynamiclib -Isrc src/parser.c src/scanner.c -o "$dest/jai-new.dylib" &&
  mv "$dest/jai-new.dylib" "$dest/libtree-sitter-jai.dylib"
```

## Benchmarks

`test/benchmark.c` and `test/compare.py` time full parses and midpoint
single-character incremental edits (`VERIFY=1` checks incremental/fresh AST
equivalence):

```sh
cc -O2 -I/opt/homebrew/include -Isrc test/benchmark.c src/parser.c src/scanner.c \
  -L/opt/homebrew/lib -ltree-sitter -o /tmp/bench_jai
VERIFY=1 /tmp/bench_jai < /tmp/jai_files > /tmp/run1
```

Interleaved 3-pass medians across 726 Jai files (712 Jai SDK files + 14 ECS
files; 671 comparable across all three revisions, `cc -O2` on macOS arm64):

| Revision | Library | Errors | Full p50 / p95 / total | Edit p50 / p95 / total |
| --- | ---: | ---: | ---: | ---: |
| Legacy (`39294a9`) | 14.7 MB | 29 / 726 | 0.658 / 8.159 / 1371.2 ms | 0.106 / 2.039 / 345.1 ms |
| Editor rewrite (`b5bd675`) | 0.3 MB | 0 / 726* | 0.514 / 5.966 / 1110.3 ms | 0.340 / 4.943 / 882.3 ms |
| Structural rewrite | 4.1 MB | 0 / 726 | **0.223 / 2.020 / 389.9 ms** | **0.031 / 0.260 / 58.7 ms** |

\*`b5bd675` flattened expressions and silently accepted invalid syntax.
`structural-rewrite` passes 726/726 files with 0 errors, 0 `VERIFY=1`
mismatches, and 32/32 corpus tests.
