# tree-sitter-jai

A structural Tree-sitter grammar for modern Jai (beta 0.3.x) with full
statement, declaration, type, directive, and operator-precedence ASTs, local
syntax-error recovery, and fast full and incremental parsing.

## Reading the tree

```jai
system_storage = {
    separate = register(separate_enemies),
};
```

The braces form an `anonymous_struct_literal`. Each named entry is a
`field_initializer`. Its value can be a call, so the same query finds
`register` here and in an ordinary statement:

```scheme
(call_expression function: (identifier) @function.call)
```

For member calls, match a `member_expression` in the same field. See
`queries/highlights.scm` for examples. For navigation, start at a
`procedure_declaration` and use its `name` field (`identifier` or
`operator_name`) and `procedure` child for the signature. A callback can
instead be a `procedure_literal`.

Expressions produce structured `binary_expression`, `unary_expression`,
`cast_expression`, `range_expression`, `ifx_expression`, `quick_lambda`,
`call_expression`, `member_expression`, and `index_expression` nodes with real
operator precedence. Invalid syntax (such as `bad := + ;`) produces a local
error while allowing following declarations to recover.

## Design

- `grammar.js` covers modern Jai beta 0.3.x syntax: declarations, operator
  overloads (`operator !`, `operator []=`, etc.), dotless struct and array
  literals, tagged unions, `#overlay`, filtered `using,only`/`except`/`map`,
  first-class `Scope` directives, `defer,scope(...)`, `push_context,defer_pop`,
  `return,invoker` / `return,macro_constant`, `#if` / `#ifx` / `#insert` /
  `#run` / `#code` / `#asm` / `#no_aoc` / `#no_abc`, and split identifiers
  (`this_is_split_for\   _alignment`).
- `src/scanner.c` is stateless and self-contained. It handles nested block
  comments, delimited `#string` heredocs (using a stack tag buffer for common
  delimiters), trailing-dot floats (`1.` vs `1..5`), and `#directive`
  dispatch so `ts_lex` stays at 242 states (under Tree-sitter's 300-state
  optimization cutoff, keeping `-O2` enabled).
- `identifier` uses inline ASCII/UTF-8 ranges (`[_a-zA-Z\u00A0-\u{10FFFF}]`)
  so `ts_lex` avoids per-byte Unicode binary searches (`set_contains`).

## Build and test

The generated parser is checked in (Tree-sitter CLI 0.26.3, ABI 15). After
changing `grammar.js`, run `tree-sitter generate` and commit `src/` together
with `grammar.js`.

```sh
tree-sitter test
JAI_HOME="$HOME/Jai" sh test/check-distribution.sh
```

To build and install the shared library for Emacs on macOS:

```sh
dest="$HOME/.emacs.d/tree-sitter"
mkdir -p "$dest"
cc -O2 -dynamiclib -Isrc src/parser.c src/scanner.c -o "$dest/jai-new.dylib" &&
  mv "$dest/jai-new.dylib" "$dest/libtree-sitter-jai.dylib"
```

Run the companion `jai-ts-mode` ERT suite from `~/.emacs.d/vendor/jai-ts-mode`:

```sh
emacs -Q --batch -L . -l tests/jai-ts-mode-test.el -f ert-run-tests-batch-and-exit
```

## Benchmarks

Reproducible C-API full-parse and single-character incremental-edit benchmarks
live in `test/benchmark.c` and `test/compare.py`. `VERIFY=1` checks that every
incremental reparse produces an AST identical (symbols, byte ranges, fields,
and missing flags) to a fresh parse.

```sh
cc -O2 -I/opt/homebrew/include -Isrc test/benchmark.c src/parser.c src/scanner.c \
  -L/opt/homebrew/lib -ltree-sitter -o /tmp/bench_jai
VERIFY=1 /tmp/bench_jai < /tmp/jai_files > /tmp/run1
```

Interleaved 3-pass medians across 726 Jai files (712 Jai SDK distribution files
+ 14 ECS project files; 671 comparable across all three revisions, compiled
with `cc -O2` on macOS arm64):

| Revision | Library | Parse errors | Full p50 / p95 / total | Edit p50 / p95 / total |
| --- | ---: | ---: | ---: | ---: |
| Legacy (`39294a9`) | 14.7 MB | 29 / 726 | 0.658 / 8.159 / 1371.2 ms | 0.106 / 2.039 / 345.1 ms |
| Editor rewrite (`b5bd675`) | 0.3 MB | 0 / 726* | 0.514 / 5.966 / 1110.3 ms | 0.340 / 4.943 / 882.3 ms |
| Structural rewrite (`structural-rewrite`) | 4.1 MB | 0 / 726 | **0.223 / 2.020 / 389.9 ms** | **0.031 / 0.260 / 58.7 ms** |

\*`b5bd675` flattened expressions into token soup and silently accepted invalid
syntax. `structural-rewrite` parses all 726/726 real Jai files with 0 errors,
passes `VERIFY=1` with 0 mismatches, passes 32/32 corpus tests, and flags
invalid syntax as local errors.
