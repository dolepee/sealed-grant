# Check that your sealed quote is retrievable, without opening it

A bidder or independent desk can check its own roster slot before leaving. Supply the exact Arc testnet round address and A or B. Anyone else can repeat the same read without a wallet, keys, or bidder contact. This command never calls a decryption function. Do not send it a salt, a price or a seed phrase.

From storage/ with Node 22+ and Foundry cast:

    npm ci --ignore-scripts --no-audit --no-fund
    node bid-receipt.mjs ROUND_ADDRESS A
    node bid-receipt.mjs ROUND_ADDRESS B [ARC_BLOCK_NUMBER]

Omit the optional block number to select the current block. In a historical check, Arc fields come from that block and the Morse storage read happens **now**. The JSON prints both clocks, the canonical block hash, the roster wallet, the publicly reversible Walrus blob ID and both byte digests. Re-fetch with the same block number to compare. A supported round must have this release's compiled contract (immutable constructor values can vary), match the Quicknet schedule and use Arc test USDC. It is not a receipt from a person or proof of their legal identity.

* CIPHERTEXT_AND_HEADER_MATCH: Publicly fetched bytes equal the registered digest. The parsed armored AGE envelope has one tlock header for the round's pinned Quicknet chain and release number. It says **nothing about price, plaintext validity, retention duration, or guaranteed future decryption**. The pre-release header itself is not a beacon signature. Inclusion of a correct-looking header cannot prove nobody knows the private bid already.
* NOT_REGISTERED_AT_BLOCK: Nothing registered for this wallet at the selected block. Confirm you selected the intended round and roster. No empty locator is fetched.
* STORAGE_READ_UNAVAILABLE: The read failed on this attempt. Retry later; this does not prove the blob was deleted.
* CIPHERTEXT_DIGEST_MISMATCH: Bytes came back but do not match the registration. Do not treat them as the bidder's input.
* INVALID_TIMELOCK_ENVELOPE / UNEXPECTED_TIMELOCK_HEADER / ENVELOPE_TOO_LARGE: Matching bytes could not pass the supported format, single-recipient schedule or 64 KiB check. A registration alone cannot guarantee a usable offer.
* Exit codes: 0 byte+header match, 1 unsuccessful availability/registration result, 2 input/chain/runtime/read error. Requires reachability of public Arc and Morse/Sui/Walrus infrastructure. No subscription or user wallet. The data is not stored by this CLI unless you redirect its JSON output.

Actual fixtures: use round `0x28e160b2fBa2eA1d5A55Ff1ab1c04eFfEA6F02C7`. At Arc block `76493366` both slots were committed and neither was opened; both 1,064-byte blobs matched when retrieved on Dec 10. At `76493329` only A was registered. For offline checks (repository checkout, includes proof/evidence fixtures), run `node --test bid-receipt.test.mjs`. For historical **post-release** decryption and bidder commitment validation run the different published `node verify.mjs` example.
