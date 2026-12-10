#!/bin/sh
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
if [ "$#" -gt 1 ] || { [ "$#" -eq 1 ] && [ "$1" != "--live-record" ]; }; then
    echo "Usage: ./verify-release.sh [--live-record]" >&2
    exit 2
fi
export PYTHONDONTWRITEBYTECODE=1
node --test test.cjs
python3 proof/verify_arc.py
(cd sponsor && python3 -m unittest -q)
(cd proof && forge test --offline --fuzz-seed 0x01)
if [ "$#" -eq 1 ]; then
    echo "Live wallet-free historical checks (requires dependencies in storage/)."
    (cd storage && node verify.mjs)
fi
