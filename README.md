# tree-sitter-jai

A Jai grammar for syntax highlighting, indentation, and navigation. It gives
names to the structures editors use and keeps the rest of the source as
tokens inside balanced groups. This lets an editor follow calls, fields and
definitions while you're still writing a statement.

## Reading the tree

```jai
system_storage = {
    separate = register(separate_enemies),
};
```

The braces form an `anonymous_struct_literal`. Each named entry is a
`field_initializer`. Its value can be a call, so the same query finds
`register` here and in an ordinary statement.

```scheme
(call_expression function: (identifier) @function.call)
```

For member calls, match a `member_expression` in the same field. See
`queries/highlights.scm` for examples. For navigation, start at a
`procedure_declaration` and use its `name` field and `procedure` child
for the signature. A callback can instead be a `procedure_literal`.

When migrating custom queries, remove dependencies on the old `statement`,
`declarations_that_require_a_semicolon` and `struct_or_union_block` wrappers.
Inspect the current tree with `tree-sitter parse file.jai`. The generated
`src/node-types.json` lists the available fields and children.

## Design and limits

- `grammar.js` describes definitions, bindings, calls, literals and nested
  groups. It handles split identifiers such as `this_is_split_for\   _alignment`
  in the identifier rule so keyword recognition stays in the grammar.
- `src/scanner.c` handles nested comments, delimited here strings and the
  distinction between a trailing decimal point in `1.` and a range in `1..5`.
  Each scan is self-contained. Edits inside a here string can change its
  terminator without leaving delimiter state in the scanner.
- The grammar recognizes constructs such as dotless arrays, scoped defer,
  context pushes, overlays and filtered `using`. Some directives and modifiers
  are represented by generic tokens. Expressions do not encode full operator
  precedence. A successful parse can include incomplete or invalid Jai, and
  ambiguous calls and types may need compiler knowledge to distinguish.

## Build and test

The generated parser is checked in. After changing `grammar.js`, run
`tree-sitter generate` and commit the updated files under `src/` with the
grammar. The rewrite was tested with Tree-sitter CLI 0.26.3 (ABI 15).

```sh
tree-sitter test
JAI_HOME="$HOME/Jai" sh test/check-distribution.sh
```

The script parses every Jai file in `how_to`, `examples` and `modules`.
Pass additional absolute project directories as arguments. Use corpus tests
to check the specific node shape a query depends on. The distribution check
only reports parse errors. Run the companion jai-ts-mode tests after changing
node names or fields.

## Local benchmark

Both libraries were built with `cc -O2` on macOS. Each run parsed the same
712 Jai distribution files and 10 project files with the Tree-sitter CLI.
Times include startup and file reads and are medians of five runs after
one warm-up.

| Revision | Library bytes | Files without parse errors | Elapsed |
| --- | ---: | ---: | ---: |
| Before rewrite (`39294a9`) | 14,718,504 | 693/722 | 1.89 s |
| Editor grammar (`b5bd675`) | 332,552 | 722/722 | 1.51 s |

These results measure batch parsing. Interactive latency also depends on
the editor's queries and how much source an edit invalidates.
