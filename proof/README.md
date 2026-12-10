# Sealed Grant: two real testnet settlement paths

A buyer pre-funds a small advance for one fixed accessibility review. Two named, already qualified suppliers submit confidential prices before a published cutoff. A third account can retrieve the sealed offers and settle after they open, without the buyer or either bidder signing again. This is a demonstration of awarding an **advance**, not an assessment of bids for general grants or proof of work delivered.

## Reproduce without a wallet

Prerequisites: Python 3 and Foundry (tested with 1.7.1); offline contract tests require solc 0.8.24 installed. From this directory:

    python3 verify_arc.py
    forge test --offline --fuzz-seed 0x01 -vv
    python3 verify_arc.py --live

The first command checks frozen public receipt data, exact bid commitments, ciphertext bytes and the token-transfer amounts. It does not consult a chain. The third command refetches the receipts and checks the deployed runtime (accounting for immutable fields), policy fields and finalized state against the public Arc testnet RPC. It is read-only; a network outage should be reported as a failed check, not a successful replay. No wallet, signing key, password, or API key is needed. Bundle archiving is not a substitute for rechecking the chain.

## What is actually proven

The public record identifies two different registering wallets, a separate caller, two reversible Morse/Walrus blob IDs, ciphertext SHA-256 checksums and commitments to the scope, chain, contract, round, bidder, payee, price and salt. The two submitters each submitted their own onchain registration. Verified by a fresh reader: starting from the contract address, retrieve both public storage objects, check the ciphertext headers and checksums, and after quicknet round 34684132 use the published beacon to open both without either bidder's key. Storage network, settlement network and time beacon are separate systems.

The caller opened B (0.10 test USDC) first. At that point a read-only call to finish the round reverted, A remained unopened and the escrow still held all 0.10. The same caller then opened A (0.08 test USDC) and finalized. The token contract transferred 0.08 to A and 0.02 back to the buyer. [Positive settlement](https://explorer.testnet.arc.io/tx/0xf8df18c4accc41396710a4516f8343e47bdc011c3f0d8026541a4c56eb3614f4). In a **different** equally funded round with an empty roster of submissions, a caller recovered all 0.10 for the buyer only after expiry. [Full refund](https://explorer.testnet.arc.io/tx/0xdc8d17052f6e1903f1e377506d6b838132d2371bd96fc9f2a9deae46130d6929). Each round finished once; a subsequent read-only attempt to call finish reverted. No real funds were used.

Times (UTC, 9 December 2026): registration closed 22:33, the quicknet beacon round opened 22:36, missing-bid refund eligible at 22:43. Bid deadline and beacon release differ deliberately. Cached block headers bound to the receipts show the prize was transferred at 22:39:05 UTC and the distinct refund at 22:43:19 UTC.

## Boundaries users should know

* Two prequalified bidder addresses are fixed at round creation for this proof. The order of the roster, not response speed, breaks ties in favor of A. This policy is deterministic, but not neutral to A. Positive nonzero bids must fit the prepaid cap. There is no sealed identity or private bid history after opening. Any bidder may voluntarily disclose their own amount earlier.
* The contract stores the retrievable ciphertext ID and separate checksum. It validates a bidder-authorized plaintext commitment on reveal. It does **not** fetch Morse, verify a Walrus storage certificate, validate beacon signatures on Arc, or establish how the caller learned a matching plaintext. Those checks are made by the read-only client. A passing cash receipt alone does not prove correct encrypted storage.
* The app cannot judge professional qualifications, delivery, value for money, or fairness outside the stated equal-scope rule. One unavailable or malformed entry can prevent the award and force a refund. It cannot make the next, more expensive bidder win by omission. The saved original bundle includes the **empty round** refund. A separate [live round with both offers registered and only the higher one opened](https://explorer.testnet.arc.io/tx/0x72142f80da2f97f78b78c0640f6a3ad44208cb5d2f28d98f1a782e6888f60ebf) also returned the full escrow. That round intentionally withheld the lower opening; it was not a live storage outage. Receipt verification is not a general security audit.
* A caller must submit the opening/finalization transactions. The deadline does not execute a transaction itself. When both bids are validly opened before expiry, a later finalize can still pay. No continuous keeper, fee incentive or dataset retention guarantee is provided.
* Foundry verifies 13 test cases including 256 deterministic varied-price/order runs. Test signers and mock ERC20 live only in the local test harness. The 15 Arc transactions in the frozen bundle instead used actual Arc testnet USDC. `evidence/*.age` contains synthetic non-personal test material that became public as planned; no hidden live keys are bundled.

Official references: [Arc networks](https://docs.arc.io/arc/references/connect-to-arc), [Arc RPC](https://docs.arc.io/arc/references/rpc-endpoints), [drand time-lock mechanism](https://docs.drand.love/docs/timelock-encryption/).
