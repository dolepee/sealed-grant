#!/bin/sh
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
if [ "$#" -gt 1 ] || { [ "$#" -eq 1 ] && [ "$1" != "--live-record" ]; }; then
    echo "Usage: ./verify-release.sh [--live-record]" >&2
    exit 2
fi
export PYTHONDONTWRITEBYTECODE=1
node --test tests/independent.test.mjs tests/rescue.test.mjs test.cjs tests/share.test.cjs tests/settlement.test.cjs portal-picker.test.cjs
npm test --prefix portal-server
if [ -n "${PLAYWRIGHT_CORE:-}" ]; then
    node --test tests/first-screen.test.cjs portal-ui.test.cjs portal-resume.test.cjs tests/outcome-home.test.cjs tests/invitation-navigation.test.cjs
    PLAYWRIGHT_PATH="$PLAYWRIGHT_CORE" CHROME_PATH="${CHROMIUM:-}" npm test --prefix portal-core
    node tests/portal-server-browser.cjs
else
    echo "Browser checks skipped: set PLAYWRIGHT_CORE to the installed playwright-core module path and optionally CHROMIUM to your browser executable."
fi
python3 proof/verify_arc.py
(cd sponsor && python3 -m unittest -q)
(cd proof && forge test --offline --fuzz-seed 0x01)
if [ "$#" -eq 1 ]; then
    echo "Live wallet-free historical checks (requires dependencies in storage/)."
    (cd storage && node verify.mjs)
fi
