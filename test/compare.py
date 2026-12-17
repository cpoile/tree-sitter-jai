"""Compare three runs per parser, e.g. python3 test/compare.py old new."""
import statistics
import sys
from pathlib import Path


def read(path):
    rows = []
    for line in Path(path).read_text().splitlines():
        pos, size, error, full, edit, same, name = line.split(maxsplit=6)
        if same != "1":
            raise SystemExit(f"Incremental tree mismatch: {name}")
        rows.append(((name, int(size), int(pos)), int(error), float(full), float(edit)))
    if not rows:
        raise SystemExit(f"Empty report: {path}")
    return rows


def summarize(samples):
    samples.sort()
    return " ".join(f"{samples[int((len(samples)-1)*p)]:.4f}" for p in (.5, .95, .99, 1))


def main(prefixes):
    if not prefixes:
        raise SystemExit("Pass report prefixes, each followed on disk by 1, 2 and 3")
    groups = [[read(f"{prefix}{i}") for i in range(1, 4)] for prefix in prefixes]
    reference = [r[0] for r in groups[0][0]]
    for runs in groups:
        for rows in runs:
            if [r[0] for r in rows] != reference:
                raise SystemExit("File order, size or edit position differs across reports")
    eligible = [i for i, (_, _, pos) in enumerate(reference)
                if pos >= 0 and all(not rows[i][1] for runs in groups for rows in runs)]
    if not eligible:
        raise SystemExit("No comparable edits")
    print(f"{len(eligible)} comparable files of {len(reference)}. Milliseconds, p50 p95 p99 max")
    for prefix, runs in zip(prefixes, groups):
        print(prefix, "initial parse errors:", [sum(r[1] for r in rows) for rows in runs])
        for col, label in [(2, "full"), (3, "edit")]:
            vals = [statistics.median(rows[i][col] for rows in runs) for i in eligible]
            print(f"{label:4s} {summarize(vals)}  (total {sum(vals):.1f}ms)")


if __name__ == "__main__":
    main(sys.argv[1:])
