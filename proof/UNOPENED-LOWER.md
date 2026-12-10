# One visible price is not a winning bid

This is a local acceptance test for the existing contract, not a new public Arc transaction. The historical positive round paid a lower price; the original public refund round had *no* registrations. Neither proves the partial-open refund actually happened on Arc. The new case starts with two valid registrations and only the more expensive offer opened.

From proof/:

    forge test --offline --match-contract UnopenedLowerTest -vv
    forge test --offline --match-contract UnopenedLowerTest --json
    forge test --offline --fuzz-seed 0x01 -vv

Both branches use 100,000 six-decimal mock units in escrow (0.10); A commits 80,000 and B commits 100,000 before cutoff. Roster time windows use Quicknet round 34684132. Fixture locators, token, callers and time are synthetic. Neither test performs a live storage, beacon or network read. At open time, a separate caller opens B. At expiry minus one second the contract refuses finalization with just that bid: escrow remains 100,000 and no participant is paid. At expiry exactly, opening A is too late and finalization returns all 100,000 to sponsor; no subsequent finalization pays twice. In the control condition, opening A one second before expiry (same terms, commitments, amount and salts) instead pays A 80,000 and returns 20,000, even if finalization waits until expiry. That contrast rules out an invalid cheaper commitment as the reason for the refund.

## Testnet rehearsal plan, not executed by this test
1. Use a **fresh**, independently approved testnet-only escrow and cutoff/future Quicknet round. Never reuse the settled contracts or precommitted values, and do not move mainnet funds. Register two genuine newly published envelopes whose offers of 80,000 and 100,000 micro test USDC both bind these new terms, bidder, contract and round. Verify the escrow funding and both registrants' actual block timestamps before cutoff.
2. Independently fetch both registration receipts and validate both Morse envelopes first with the no-decryption tool. After release, a separate reader validates both plaintext commitments (the current bundled post-release verifier is fixed to the historical round; the fresh operator needs a matching generic verifier). This distinguishes an intentionally withheld **opening transaction** from a missing, corrupt or invalid cheaper offer.
3. Intentionally submit only B's opening before expiry. Pin a post-opening, pre-expiry block. Verify both registrations, A.opened=0, B.opened=100000, escrow 100000, done=false, and simulate finish() at that *specific* block: it must revert. Avoid an intentionally reverting signed transaction. Arc cannot guarantee mining at exactly expiry−1; the test above supplies the boundary evidence.
4. After a block with timestamp at or beyond expiry, verify the unchanged partial-open state and let an independent caller finalize **once**. Check a successful receipt, matching Refunded(100000), exact test-USDC Transfer(escrow,sponsor,100000), no Paid event or bidder payment, zero escrow and done=true. Confirm a read-only repeat simulation fails. Report hashes and timestamps for this new negative separately from the original empty-registration refund.
5. Failure mode is public: someone else can open A before expiry once its valid plaintext is released; if so, the expected result changes to normal award. Read the actual state. Do not claim the cheaper ciphertext disappeared or that no third parties can participate. This round is testnet-only and must not conflate payment of an advance with completion of work.
