# One origin, no operator keys
This private Workers + static assets release serves the actual buyer page, portal scripts and live read-only Arc/Morse API without the Mac. The public site at https://sealedgrant.dolepee.com/ uses the Pages service binding in `domain/` to reach this Worker. The workers.dev endpoint remains available for independent validation. Both serve the same assets and read only API. Only use an account already on Workers Free. No secret bindings, durable state, paid features or scheduled jobs. A workers.dev release is public; inspect the proposed host and obtain approval before deploying.

From repo root, install the locked dependencies and prepare the exact site assets from a clean Git commit. The generated `/release.json` records the commit and each static asset’s SHA-256 digest:

    npm ci --prefix portal-server
    npm ci --prefix storage
    node edge/prepare.mjs
    wrangler deploy --config edge/wrangler.jsonc --dry-run
    wrangler dev --local --config edge/wrangler.jsonc --port 8857

The Worker serves the review at `/` with root canonical metadata. The submitted `/review.html#rescue` link still works. The header opens the original `/index.html` desk. With Playwright Core and Chromium available, check the replay, then open both desk links and verify four live receipts:

    PLAYWRIGHT_CORE=/path/to/playwright-core CHROMIUM=/path/to/chrome node edge/check-browser.cjs

Optional SG_ORIGIN selects the eventual actual host for the same read-only check. No wallet, upload, decryption or transaction. Wallet-backed supplier uploads remain disabled, not simulated. Buyer offline planning remains available. This is not a hosted write-enabled supplier onboarding service.

Uses common contract bytecode, same block hash readback, AGE header and ciphertext digest verification logic from the Node CLI/server. Only successful independently retrieved registered bytes can yield a positive result. Snapshots used by receipts last at most 20 seconds per isolate. The active/read limiter is per isolate, not a global spending limit. Upstream HTTP redirects are refused by rejecting non-OK manual responses without following. Live dependency outages are inconclusive, never successful matches.

Limits: https://developers.cloudflare.com/workers/platform/limits/ . Local workerd does not certify edge CPU allowance or sustained public load. Final release gate: verify actual Free account, then two anonymous real-host rounds and four reads; watch quota/CPU errors. Do not enable metered services on error. The signed out browser check switches invitations in the same tab without carrying the prior round’s proof into the new one.

## Public hostname

The DNS zone is external to Cloudflare. The `sealedgrant` Pages project accepts the single CNAME for `sealedgrant.dolepee.com` and forwards requests through the `PORTAL` service binding. The Worker owns all logic, static assets and API routes. The Pages adapter only adds a canonical Link header to successful home and review responses. Ordinary app releases need only update the Worker. No credentials belong in either project.

After an approved adapter change, deploy from `edge/domain` using `wrangler pages deploy public --project-name sealedgrant --branch main`. Verify the custom hostname over HTTPS, compare `/release.json` with the Worker, run `SG_ORIGIN=https://sealedgrant.dolepee.com node edge/check-browser.cjs` from the repository root with the environment above, and repeat the signed out recovery, award, substitution and refund checks. Do not change apex DNS or nameservers.
