#!/bin/sh
# Parse the local Jai distribution and any additional project directories.
set -eu
cd "$(dirname "$0")/.."
jai=${JAI_HOME:-"$HOME/Jai"}
paths=$(mktemp)
trap 'rm -f "$paths"' EXIT
find "$jai/how_to" "$jai/examples" "$jai/modules" "$@" -type f -name '*.jai' -print >"$paths"
test -s "$paths"
tree-sitter parse --quiet --stat --paths "$paths"
