#!/usr/bin/env bash
# Cuts all sheets again and writes overture/art/*.png. Later scripts replace pictures of earlier ones, so the order matters.
# Needs the original sheets in ../sheets, or SHEETS=/full/path/to/them.
set -euo pipefail; cd "$(dirname "$0")"; export PYTHONDONTWRITEBYTECODE=1; art=../../overture/art
for n in cutall cut2 cut3 cut4 cut5 cut6 cut7 cut8 cut9 cut10 cut11; do echo "== $n"; python3 $n.py; done
rm -f "$art"/{pines-far,pines-near,forest,kouzy-clarinet}.png       # replaced by the forest layers and the new clarinet
