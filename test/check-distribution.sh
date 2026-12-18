#!/bin/sh
# Parse a Jai distribution directory (and any extra directories passed as args).
set -eu
cd "$(dirname "$0")/.."
jai=${JAI_HOME:-"$HOME/Jai"}
paths=$(mktemp)
trap 'rm -f "$paths"' EXIT
find "$jai/how_to" "$jai/examples" "$jai/modules" "$@" -type f -name '*.jai' -print >"$paths"
test -s "$paths"
tree-sitter parse --quiet --stat --paths "$paths"
