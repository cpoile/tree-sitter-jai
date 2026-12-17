# Jai grammar optimization plan

Keep the pre-rewrite parser (39294a9, jai-ts-mode 4d9c658) and the editor
rewrite (b5bd675, jai-ts-mode 87243d2) as independent baselines. Start the
next iteration on a separate branch. Optimize for accurate editor trees and
low latency on ordinary edits. Treat generated library size as a secondary
metric.

## What we measured

The distribution and ECS project contained 722 Jai files (17.3 MB).
The older parser accepted 693 files and the rewrite accepted 722. The
rewrite accepts invalid fragments too, so neither count measures how many
trees have the right structure.

The original CLI medians of 1.89 s and 1.51 s covered the entire batch.
The following measurements use the Tree-sitter C API on macOS with source
already in memory. Both parsers handled the same 667 files without initial
parse errors and with an eligible identifier edit. Each file contributed
the median of three runs. Times are milliseconds, excluding Emacs and
fontification.

| Operation | Pre-rewrite | Editor rewrite |
| --- | ---: | ---: |
| Full parse, median | 0.672 | 0.517 |
| Full parse, p95 | 8.34 | 6.11 |
| Incremental, median | 0.106 | 0.350 |
| Incremental, p95 | 2.10 | 5.09 |
| Incremental, worst | 15.05 | 47.40 |
| Incremental, study.jai | 0.422 | 0.766 |

On study.jai the rewrite processed multiple live parser versions in 2,518
of 4,207 full-parse steps, up from 75 of 4,106. During the edit, fragile
nodes prevented reuse 881 times, up from 268. Investigate ambiguity first.
These are trace events from one edit, not counts of unique nodes or proof
that any single conflict caused the slowdown.

## 1. Commit a repeatable benchmark first

- Record source hashes, file sizes, parser revisions, compiler flags,
  runtime version and machine. Keep local sources outside the repository.
  Run test/check-distribution.sh with the Jai SDK and project directories.
  Report failures separately so dropping hard files cannot improve a score.
- Build both libraries with the same optimization flags. Time full parses
  with ts_parser_parse_string. For the first comparison, find an identifier
  at or after the file midpoint using the rewrite tree. Save its starting
  byte offset and replace one ASCII byte at that same position for both
  parsers. Time ts_tree_edit plus reparsing with the edited old tree.
- Expand to insertions, deletions, incomplete delimiters, comments, here
  strings and edits near the start and end. Compare each resulting tree
  with a fresh parse of the edited text, including fields and ranges.
- Warm up, alternate revisions, report median, p95, p99 and slowest files.
  Measure Emacs refontification and indentation separately. Collect debug
  traces outside timed runs and count competing versions and reuse failures.

## 2. Lock down correctness before tuning

Add corpus assertions for exact node kinds, fields and source spans. Check
both baselines and record intentional differences. Start with known failures.

| Input | Expected structure |
| --- | --- |
| `x := a + b * 2;` | Complete initializer with multiplication nested under addition |
| `return x + 1;` | Return owns the entire expression |
| `if a + b > 0 { visit(); }` | Condition and body belong to the same statement |
| `for i: 0..10 { visit(i); }` | Iterator owns the range and the loop owns the body |
| `defer cleanup();` | Deferred call belongs to the defer statement |
| `return true, {x = 1};` | Second result is a struct literal with a named field |
| `PFN :: #type () -> void;` | Procedure type without a spurious call |
| `data = { item = register(x) };` | Field value is a call with register in the function field |
| `bad := + ;` | Local error with the following declaration still intact |

Map syntax changes in the installed Jai changelog to positive and negative
fixtures. Audit real declaration and call ranges, including foreign
prototypes, nested types and callbacks. Test the corresponding Emacs faces,
Imenu entries, navigation, indentation and incremental updates.

## 3. Change one grammar family per commit

1. Separate statement, expression, type and literal contexts. Narrow the
   catch-all item and punctuation alternatives. Keep recovery local.
2. Share postfix rules for calls, members and indexing. Add explicit unary
   and binary precedence. Check type applications and array ambiguity.
3. Restore complete declarations, assignments, returns and control flow.
   Distinguish blocks from struct literals at the point of use.
4. Give directives dedicated rules where their structure affects editing.
   Retain split identifiers and the stateless scanner where tests agree.
5. Remove conflicts individually. Prefer static precedence when syntax
   decides the interpretation. Document each remaining dynamic conflict
   with a minimal example and compare reuse traces.

Regenerate the parser, run tree-sitter test, the distribution check, Emacs
ERT and benchmarks after each stage. Commit matching query and mode changes
alongside each grammar milestone. Avoid publishing intermediate rewrites.

## 4. Decide whether to adopt

Require all 722 baseline files to parse, the structural fixtures to pass,
and incremental results to agree with fresh parses. On the same machine
and corpus, target incremental median and p95 at least as fast as the
pre-rewrite parser and full parses faster than the rewrite. Investigate
large-file outliers separately. Document any tradeoffs and migration steps
before switching the installed grammar or publishing a replacement.
