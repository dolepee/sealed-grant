# Verify settlement without trusting the Sealed Grant operator

Base: https://github.com/dolepee/sealed-grant/tree/3bed0b2b3851c88f6d4e685bab561322a765f709

This workflow is read only. It does not require a user wallet, signing authority, a Sealed Grant API or a new deployment. The original purchase path is not enabled by this change. The test rounds use synthetic scopes and test USDC. No intervention took place in the past, and no bidder lost a real purchase.

## December 10 caller and timing check

The award has an additional check using canonical transaction data directly from Arc. The verifier derives both open calls from the files and their Arc registrations, then matches the actual transaction inputs, addresses, block inclusion, success receipts, opening times and final finish call. The opening window ran from 19:48:36 to 19:56:36 UTC. B opened at 19:48:59, A at 19:51:01 and payment followed at 19:52:38. The three senders matched 0xfe1f2395330ee8a286173b9330b5f972e765d0bc, which is not the buyer or either supplier. This is evidence of a distinct address, not separate people, an attempted suppression, or what originally produced the opening arguments. This additional trace applies to the supplied award example, not arbitrary rounds.

The independent replay proves that the missing opening could be reconstructed and accepted at the earlier block. It was not a new transaction. The original public activation and payment records still belong to the earlier test. The partial refund was separate, with no successful A opening.

## Start here

Fastest browser path: from the root of this extracted, public-source-only folder, run `python3 -m http.server 8791 --bind 127.0.0.1`, open http://127.0.0.1:8791/ and use the top review controls. Do not run this from a directory containing unrelated private files. No Sealed Grant API is present in this mode. Stop with Ctrl+C. For a static host preserve the nested `portal-core/portal-core.js` path and serve JavaScript modules with the proper MIME type. The earlier portal links require their own server.

Node 26.4 was used. The CLI uses the checked-in public browser cryptography bundle, no installation needed. For the browser use a clean environment, without operator credentials, and the pinned local server dependencies:

```sh
npm ci --prefix storage --ignore-scripts --no-audit --no-fund
npm ci --prefix portal-server --ignore-scripts --no-audit --no-fund
PORT=8791 node portal-server/server.mjs
```

Open http://127.0.0.1:8791/ in a modern browser. The server delivers local static files. It is not an authority for the independent review. No service worker, accounts or secrets are needed. The old portal and its server are separate; use the review links at the top.

1. **Recover the missing quote.** See Arc at block 76648729. B had opened at 0.10. A had registered but not opened. Retrieve the registered files directly and unlock A at 0.08 using the public Quicknet beacon. Simulate the public opening at that historical block. The contract accepts A's opening in simulation but refuses settlement without it. This is not a new transaction. It does not claim anyone performed that recovery at the time.
2. **Check what actually happened.** Re-read the current finalized record and its canonical receipt. A received 0.08, the buyer got 0.02, and the escrow balance was zero when tested. Check the evidence section for independent links.
3. **Try passing B's quote off as A's.** A disposable local copy substitutes B's genuine file and B's matching SHA256. It still fails the bidder and commitment checks. A timeout must not count as a rejection.
4. **Compare the refund.** In a separate round both files were present, but only B had an opening on Arc. After expiry the buyer got 0.10 and neither supplier was paid. A's unopened offer remains encrypted in this check. A's opening was deliberately withheld, not lost.
5. **Check another round or settlement.** Supply a trusted public Round v2 address or an Arc testnet settlement transaction hash. No private keys. A known example address suggests its receipt; for an unrelated closed round use its settlement hash for payout verification. The copy link action uses a public transaction hash only. Reopening checks it again.

## Read only CLI and test commands

```sh
node check-round.mjs award 76648729
node check-round.mjs award
node check-round.mjs refund
node check-round.mjs 0xfa1056d718df3953a35027272e2963e75f10b1cc4f4be40c9dbda5b5a9e2b67f
node --test tests/independent.test.mjs
node tests/independent-live.mjs
```

The optional block argument takes a positive Arc block number and a public round address or named example, not a transaction hash. Exit 1 means a required check failed; exit 2 means incomplete evidence. A valid pre-release snapshot can still have incomplete file verification. No inference about an unavailable service or missing payment should be drawn solely from an error.

For the browser checks, use a locally installed Playwright Core and Chrome or Chromium. Set PLAYWRIGHT_CORE to the full module directory if not resolved by Node, and CHROMIUM to the executable path. The following commands assume the pinned server packages above are installed.

```sh
node --test tests/independent.test.mjs tests/outcome-home.test.cjs tests/settlement.test.cjs
node tests/draft-time.cjs
node tests/independent-static.cjs
node tests/independent-browser.cjs
node tests/independent-failure.cjs
```

The browser tests use temporary loopback servers, fresh headless contexts, no extensions and no account. A request to the product API fails the test. The failure suite additionally blocks individual public sources. Live checks require public endpoint availability, archive reads, CORS and a reasonably accurate device clock. They are not constant-time benchmarks.

## Checks on December 12, 2026

* Nine offline unit and existing home/settlement tests passed. Tests include exact expiry, A tie priority, award after expiry if both opened, partial opening, an unavailable archive, and a forbidden write method, and out of order, duplicate, missing or rate limited batch responses.
* Official archive reads via eth_call: before the beacon at 76647204 settlement refused; A recoverable at 76648729 while settlement refused; both open at 76649165 settlement allowed; one missing after expiry at 76583656 settlement allowed as refund. These were unsettled states. No state was changed.
* Live settlement checks passed at Arc snapshot 76965174 for award and 76965239 for refund. The receipt blocks are 76649166 and 76583657 respectively. Substitution of another round, another supplier, a changed payout and an unrelated receipt were rejected. See [award](proof/FRESH-BROWSER-ROUND.md) and [refund](proof/BROWSER-PARTIAL-REFUND.md).
* The procurement version matched actual calls at Arc snapshot 76973847. Fresh 375 and 1280 px browser runs completed the recovery, matched all three historical calls, rejected quote substitution and verified the refund. The standalone 390 px build passed again at snapshots 76974495 and 76974514, with 10.05 seconds for historical recovery, 7.90 for the award and 9.88 for the refund. The measured numbers are not a latency promise. During development concurrent requests hit a public rate limit; batch getters now match responses by ID and fail closed on missing, duplicate and rate limited responses.
* The optional six hour unsigned draft control was checked on a UTC day boundary. It sets a proposed expiry six hours after the rounded Quicknet release. No purchase occurred. Earlier outage checks passed for an unavailable archive, missing Walrus file, blocked Quicknet and a pasted refund receipt. These are additional local tests, not hosted availability claims.

## Separate static preview

From this source tree with Node 26, use `node edge/standalone.mjs ../new-static-preview` with a new target folder. The output strips API-dependent legacy controls and includes only the procurement demo, public checks and associated assets. Run `node tests/independent-static.cjs ../new-static-preview` to exercise it. From the output folder use `python3 -m http.server 8791 --bind 127.0.0.1` for local viewing. Use the source tree for the CLI and optional draft planner, not the static bundle. The static bundle is a separate preview, not a replacement for existing API routes. To keep existing URLs, use the full project release process in edge/README.md from a separately approved clean commit.

## What the answer means

The verifier checks the Round v2 runtime template (immutable fields masked as in storage/receipt-core.mjs), roster, token, schedule, budget, entries, pinned block hash, chain ID, and transaction receipt inclusion. It checks the exact contract event and token transfers in order, and reports the round balance separately. It does not equate a finalized flag with a payment. A missing quote file can leave comparison incomplete even if a canonical transfer receipt still proves money moved. A failed simulation is not assumed to be a contract refusal unless the RPC reports a revert.

Direct public reads use rpc.testnet.arc.io, aggregator.walrus-testnet.walrus.space and api.drand.sh. The registered identifiers point to the encrypted files originally uploaded through Morse. Bytes are checked against the Arc SHA256 registration. This is not proof of who uploaded a file, of permanent availability, or of Morse provenance by itself. The browser uses the existing pinned tlock client and verifies the quote against scope, bidder, beneficiary, amount, round and commitment. No offer is opened before its release time. After expiry the tool does not decrypt an offer that was never opened on Arc. In a recovery simulation the public RPC receives the same quote opening arguments a caller would have used after release. The check does not make prices private after release.

Trust remains in the public RPC, the pinned beacon network, the device and the code the reviewer runs. This is not an Arc light client or a proof of completed supplier work. The contract does not itself fetch from Walrus or prove the origin of an opening. The displayed result cannot establish human intent or adjudicate offchain fairness. A user must independently identify the intended round. A public beacon removes dependence on a private reveal key, not the need for someone to submit transactions while the window is open.
