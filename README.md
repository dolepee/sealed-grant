# Sealed Grant | Two suppliers, one sealed purchase

A buyer requests the same work from two qualified suppliers and puts the maximum advance in escrow. A single visible price cannot win. After the scheduled public beacon, **anyone can retrieve a valid registered quote from Walrus and open it on Arc before expiry**. Neither the buyer nor the service operator holds a private release key. If nobody completes both openings in time, the buyer can recover the advance instead. Recovery needs available files, a published beacon and a timely transaction. It is not automatic.

**[Compare the actual refund with the simulated rescue](https://sealedgrant.dolepee.com/)**. The examples are synthetic procurement rounds from December 10, 2026. No new purchase is claimed. Source base: [3bed0b2](https://github.com/dolepee/sealed-grant/tree/3bed0b2b3851c88f6d4e685bab561322a765f709).

## Start with the missed award

[Replay a purchase before either price was opened](https://sealedgrant.dolepee.com/review.html#rescue). A single caller could have retrieved both Morse files from Walrus, unlocked them using drand and opened both quotes plus settlement on Arc in one call. Compare the simulation with the real refund on the same purchase. No funds move during this check.

The recorded example and public receipt links load without a chain request. Select **Recheck with live public data** to recompute the historical test. A network failure is not a verified check. If the public Arc endpoint is unreachable or rate limited, you can choose **Restart with dRPC**. This sends the same public requests to another Arc testnet provider and starts the proof from scratch. It does not bypass a failed commitment, a different chain or a contract refusal. No provider can replace missing Walrus files or a broken beacon.

## See the cheaper quote change the outcome

For the separate paid purchase, select **Opening** in the [replay](https://sealedgrant.dolepee.com/) or **Payment** to check the award. The browser reads Arc, Walrus and drand directly. The [records and tools](https://sealedgrant.dolepee.com/index.html) and [release manifest](https://sealedgrant.dolepee.com/release.json) remain available. The [GitHub Pages preview](https://dolepee.github.io/sealed-grant/) opens with the missing quote in the paid purchase. Use the main site for the refund and rescue comparison.

For local use, run `python3 -m http.server 8791 --bind 127.0.0.1` and visit http://127.0.0.1:8791/review.html. Stop the server with Ctrl+C. No wallet, app API or contracts installation is needed for the top review controls.

1. **Recover the missing quote.** A buyer locked 0.10 test USDC for an accessibility review. At Arc block 76648729, B’s 0.10 was the only recorded opening. The buyer could not pay B by default. In a read only replay, the browser retrieves both Morse files from Walrus, opens them with Quicknet and simulates A’s missing 0.08 opening. It succeeds with 7 minutes 37 seconds remaining in the actual eight minute window. Nothing is broadcast.
2. **Check what actually happened.** [B opened first](https://explorer.testnet.arc.io/tx/0xf275845d8d82aad77b7085f9ad75ebac7258fa544a224b96c98e9c122d75220c), then [A opened](https://explorer.testnet.arc.io/tx/0xc4d32c274f3c0fac7b852a85e7e18359f59d498d0aa894edcf7032abcb6a981d), then [Arc paid A 0.08 and returned 0.02 to the buyer](https://explorer.testnet.arc.io/tx/0xfa1056d718df3953a35027272e2963e75f10b1cc4f4be40c9dbda5b5a9e2b67f). The verifier compares the full opening arguments with the recovered quotes and checks that one address other than the buyer or suppliers sent all three successful calls. This does not prove different human owners, deliberate withholding in this award, or the original caller’s source for the data.
3. **Compare the refund.** In the [separate December 10 partial opening](proof/BROWSER-PARTIAL-REFUND.md), both suppliers registered but A’s opening was deliberately withheld. B was not paid. The [refund](https://explorer.testnet.arc.io/tx/0x72142f80da2f97f78b78c0640f6a3ad44208cb5d2f28d98f1a782e6888f60ebf) returned 0.10 after expiry. This is not the [empty registration control on December 9](https://explorer.testnet.arc.io/tx/0xdc8d17052f6e1903f1e377506d6b838132d2371bd96fc9f2a9deae46130d6929). [Which test proves what](proof/UNOPENED-LOWER.md).
4. **[Could this refund have been avoided?](https://sealedgrant.dolepee.com/review.html#rescue)** Replay the same refunded purchase with 4m 25s left and neither quote open. Settlement fails with either quote alone. Opening both and settling together in one simulated call would pay A 0.08 and return 0.02. After expiry, that same rescue fails. The real refund stands. [Evidence, limits and unsigned rescue requirements](proof/RESCUE.md).

The clock matters. An opening at expiry is too late. If both offers already opened in time, settlement still awards the lower price even after expiry. A longer window gives someone time to intervene but postpones a refund. A six hour window is an optional planning choice, not a completed run.

## Independent reproduction

With Node 26 in this source folder, no dependency install is needed for these checks:

```sh
node check-round.mjs award 76648729
node check-round.mjs award
node check-round.mjs refund
```

See [the reproduction guide](INDEPENDENT-REVIEW.md) for source checks, limitations and test commands. This is an advance, not payment for completed work. Public network access is required. The original receipt checks are available under **Two outcomes, one rule**.


## Original receipts and background




[Open the original receipt records](https://sealedgrant.dolepee.com/#verify-outcomes) to verify the award and refund rounds without an account or wallet. Open the original award or refund record, then **Check receipt A** or **Check receipt B** to compare the Morse file with its Arc registration. The hosted preview is read only; new encrypted uploads require an operator running the local service.

A buyer sets one scope, prequalifies two suppliers, and escrows the maximum advance on Arc testnet. Suppliers submit prices sealed until a public drand round. When both offers open correctly, the lower bid receives the advance and the buyer gets the balance. If a bid is missing or cannot open, the remaining bidder cannot win by default; after expiry the buyer can recover the escrow.

The [Dec 10 browser-round record](proof/FRESH-BROWSER-ROUND.md) lists the two registrations, Morse blob identifiers, opening transactions and final transfers. The rehearsal used a temporary write-enabled testnet operator and dedicated test signers. The permanent preview remains read only.

## Run the linked supplier desk

From a checkout with Node 24.5+ or 26, install the pinned dependencies and start the local service:

```sh
npm ci --prefix storage --ignore-scripts --no-audit --no-fund
npm ci --prefix portal-server --ignore-scripts --no-audit --no-fund
npm ci --prefix portal-core --ignore-scripts --no-audit --no-fund
node portal-server/server.mjs
```

Open http://127.0.0.1:8788. Choose **Verify an award**, then **Check receipt A**. This reads the existing Arc testnet settlement and its Morse file; no wallet or transaction is needed. If your Node host requires an existing HTTPS proxy, current Node releases support starting with `NODE_USE_ENV_PROXY=1`.

The buyer uses **Share a funded round** with the original public terms and the actual funded testnet contract. The generated link keeps the scope in the URL fragment; only the contract address is sent to the API for this check. Anyone you forward it to can read those terms.

A supplier can prepare a bid locally, approve only the encrypted storage payload, then separately register with their own wallet. An opener can independently check the registered encrypted offer and use the timed opening, then explicitly request an Arc transaction. **The local server starts with uploads disabled.** Automated UI tests simulate wallet prompts. Separate testnet runs exercised real storage and registration; the ordinary MetaMask registration below is not an end-to-end award. See [portal server setup and limits](portal-server/README.md). The plaintext price and salt never go to the upload API.

If you decline the registration wallet prompt or refresh the same tab after a confirmed encrypted upload, reconnect the original bidder wallet and choose **Review registration in wallet**. The desk reuses the original registration metadata, not a second upload; it does not store your price, salt or wallet signature. An upload that never returned a known result, an uncertain wallet send, a different registration, or a closed registration window cannot be retried from this flow. Check the public record and ask the operator to reconcile if needed. The progress record is local to this browser tab; closing it or clearing site data is not recoverable through this feature.

## Try it without a wallet

Use the local HTTP instructions above for this release; a file URL cannot load its browser modules. The [practice desk](practice.html) is a simulation and never writes to a chain.

1. Run `python3 proof/verify_arc.py` for saved receipts and ciphertext checks. This is offline evidence, not a fresh network read.
2. Run `cd storage && npm ci --ignore-scripts --no-audit --no-fund && node verify.mjs` (Node 22+ and Foundry cast). It starts from the public Arc contract, fetches both ciphertexts through Morse/Walrus testnet, checks their digests and the Quicknet beacon, then reopens both offers without either supplier's key. Allow time for public endpoints. Storage can expire; use the separately labeled saved proof if retrieval fails.
3. For the contract and tests, see [the proof kit](proof/README.md). Run `./verify-release.sh` to reproduce the offline desk, API, sponsor and contract checks. For browser checks, set `PLAYWRIGHT_CORE` to your installed playwright-core module path and `CHROMIUM` to a local Chromium or Chrome executable if needed. Browser checks use captured public fixtures and simulated wallet writes. [The local partial-opening rehearsal](proof/UNOPENED-LOWER.md) is a separate offline contract test.

## What the testnet runs establish

Each row is a different round. All amounts are test USDC and the scopes were synthetic.

| Round | What happened | Independent evidence |
| --- | --- | --- |
| Both bids opened | B opened first; a read-only settlement attempt was refused. Once A opened, A received 0.08 and the buyer recovered 0.02. | [Award transaction](https://explorer.testnet.arc.io/tx/0xf8df18c4accc41396710a4516f8343e47bdc011c3f0d8026541a4c56eb3614f4) |
| Neither supplier registered | The separate empty control returned the full 0.10 to the buyer after expiry. | [Empty-round refund](https://explorer.testnet.arc.io/tx/0xdc8d17052f6e1903f1e377506d6b838132d2371bd96fc9f2a9deae46130d6929) |
| Both registered, only B opened | Both encrypted offers were stored. With A left unopened on purpose, B could not win by default. The buyer recovered 0.10 after expiry. This tests the rule, not a real file loss. | [One-open-bid refund](https://explorer.testnet.arc.io/tx/0x72142f80da2f97f78b78c0640f6a3ad44208cb5d2f28d98f1a782e6888f60ebf) |
| Ordinary MetaMask registration | In another funded round a supplier used MetaMask to register. An independent check retrieved the matching 1,064-byte encrypted Morse file. Only that supplier registered; the independent refund returned the full 0.10 to the sponsor after expiry, with nothing paid to suppliers. This was not a two-supplier award. | [Wallet registration](https://explorer.testnet.arc.io/tx/0xd0561f2306ce1e767410fbedf6dc7537a8d1333f278478faef54f52a2caa66d9) · [Full refund](https://explorer.testnet.arc.io/tx/0x561d099dab18fa3597fed6ebb04881346274784a23492e58e55c156e4d2efd1e) |

## What happened before the source was published

* **9 December 2026, 22:33 UTC:** Registration closed for the funded test round. The two recorded Arc registrations bind distinct suppliers to their encrypted Morse/Walrus files.
* **22:36 UTC:** Quicknet round 34684132 reached its opening time. The higher offer was opened first; an attempt to settle with just that offer was refused in a read-only chain call.
* **22:39:05 UTC:** After the second opening, Arc recorded payment to the lower bidder and returned the remaining escrow to the sponsor.
* **22:43:19 UTC:** Arc recorded the full refund on a separate round with no submissions.

These are dated product milestones, not backdated Git history. [Reproduce the saved and live checks](proof/README.md).

## Operate a new testnet round

1. **Buyer:** Open [Start a round](round.html) locally to build a portable round file and exact terms. Share the round fingerprint separately over a channel the recipient trusts. Use the [unsigned sponsor planner](sponsor/README.md) to set the exact scope, two bidders, cap, cutoff, Quicknet round and refund time. Review the plan before separately deploying, approving and funding.
2. **Each supplier:** Use the [supplier intake CLI](supplier/README.md) with the verified contract, your listed bidder address and the exact scope file. It creates the sealed offer and registration metadata. Separately upload the ciphertext with Morse, cold-read it to verify the checksum, and register its public blob ID and commitment on Arc before cutoff.
3. **After registering:** A supplier can use the [independent bid receipt](storage/BID-RECEIPT.md) without a wallet. It checks what was registered and whether the encrypted bytes still match and target the correct release. A storage outage is not proof that a bid was invalid.
4. **Opener:** After the beacon, retrieve and open both bids against their commitments. An operator sends the acceptance and settlement transactions. If a valid bid cannot be opened before expiry, use the refund path rather than paying the other bidder. See [contract and evidence details](proof/README.md).

This is a fixed-scope advance, not evidence that work was delivered. Arc verifies the revealed commitment and settles funds; a separate verifier checks Morse/Walrus retrieval and the beacon. New rounds require explicit operator steps. No automatic keeper, issuer mainnet funds or wallet secrets are included.
