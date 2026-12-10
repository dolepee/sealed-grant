# Sealed Grant

A buyer sets one scope, prequalifies two suppliers, and escrows the maximum advance on Arc testnet. Suppliers submit prices sealed until a public drand round. When both offers open correctly, the lower bid receives the advance and the buyer gets the balance. If a bid is missing or cannot open, the remaining bidder cannot win by default; after expiry the buyer can recover the escrow.

## Run the linked supplier desk

From a checkout with Node 22+, install the pinned dependencies and start the local service:

```sh
npm ci --prefix storage --ignore-scripts --no-audit --no-fund
npm ci --prefix portal-server --ignore-scripts --no-audit --no-fund
node portal-server/server.mjs
```

Open http://127.0.0.1:8788. Choose **Inspect a closed round**, then **Check receipt A**. This reads the existing Arc testnet settlement and its Morse file; no wallet or transaction is needed. If your Node host requires an existing HTTPS proxy, current Node releases support starting with `NODE_USE_ENV_PROXY=1`.

The buyer uses **Share a funded round** with the original public terms and the actual funded testnet contract. The generated link keeps the scope in the URL fragment; only the contract address is sent to the API for this check. Anyone you forward it to can read those terms.

A supplier can prepare a bid locally, approve only the encrypted storage payload, then separately register with their own wallet. An opener can independently check the registered encrypted offer and use the timed opening, then explicitly request an Arc transaction. **The local server starts with uploads disabled.** This candidate was rehearsed with simulated wallet messages and mocked new storage writes; it has not run a newly funded end-to-end round. See [portal server setup and limits](portal-server/README.md). The plaintext price and salt never go to the upload API.

## Try it without a wallet

Open [index.html](index.html) locally for the recorded award and refund. The [practice desk](practice.html) is a simulation and never writes to a chain.

1. Run `python3 proof/verify_arc.py` for saved receipts and ciphertext checks. This is offline evidence, not a fresh network read.
2. Run `cd storage && npm ci --ignore-scripts --no-audit --no-fund && node verify.mjs` (Node 22+ and Foundry cast). It starts from the public Arc contract, fetches both ciphertexts through Morse/Walrus testnet, checks their digests and the Quicknet beacon, then reopens both offers without either supplier's key. Allow time for public endpoints. Storage can expire; use the separately labeled saved proof if retrieval fails.
3. For the contract and tests, see [the proof kit](proof/README.md). Run `./verify-release.sh` to reproduce the desk, sponsor and contract checks. [The partial opening refund](proof/UNOPENED-LOWER.md) is a local rehearsal and is not the live empty-round refund in the table.

| Real testnet result | Receipt |
| --- | --- |
| 0.08 test USDC paid to the lower bidder; 0.02 returned | [Arc award](https://explorer.testnet.arc.io/tx/0xf8df18c4accc41396710a4516f8343e47bdc011c3f0d8026541a4c56eb3614f4) |
| A separate round with no submissions refunded all 0.10 test USDC | [Arc refund](https://explorer.testnet.arc.io/tx/0xdc8d17052f6e1903f1e377506d6b838132d2371bd96fc9f2a9deae46130d6929) |

In the award round, the higher bid was opened first. A read-only call to settle before the lower bid opened was refused. Payment followed only after both opened. The live refund was a separate empty round, not this award round.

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
