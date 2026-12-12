# Could this refund have been avoided?

This is a read only counterfactual for the **same** [synthetic purchase that refunded](BROWSER-PARTIAL-REFUND.md), not a new transaction or a different award. [Run the check](https://sealedgrant.dolepee.com/review.html#rescue) or use Node 26 from the source root: `node check-rescue.mjs`. No wallet, app API or installed dependencies are needed.

## One round, three tests

1. Block 76583091 had 264 seconds left. B had opened at 0.10 test USDC. A was registered but not opened. Direct settlement and settlement via Multicall3 both reverted.
2. At that **same block**, retrieve both registered ciphertexts from Walrus, check SHA256, open with drand Quicknet, and check the chain, round, scope, payee and commitment. From a neutral test address, simulate one exact zero value Multicall3 `aggregate3` request with two mandatory calls: `open(A,…)`, then `finish()`. It succeeds. A second instrumented simulation wraps the same calls with balance and completion reads. Escrow changes by −100,000, A by +80,000, B by zero and buyer by +20,000 micro test USDC. All four deltas must match and the round must finish. Gas is not included.
3. At block 76583656, after expiry but before settlement, the same two call request reverts. Settlement alone still works and returns the entire advance to the buyer in simulation. The [real refund at 76583657](https://explorer.testnet.arc.io/tx/0x72142f80da2f97f78b78c0640f6a3ad44208cb5d2f28d98f1a782e6888f60ebf) is checked separately against its canonical receipt, event and exact transfer. Nobody was paid in that round. The 0.02 in the alternative is change, not savings versus a refund.

The archive proves what the EVM would have accepted using the files retrievable now. It does not prove network availability then, transaction inclusion, intent, different human operators or delivery. It cannot reverse the refund. No historical request is offered for signing.

## Where the files came from

The certification transactions below pair a Morse RecipientFileCreated event with Walrus BlobCertified for each 1064 byte ciphertext. Compare the contract and supplier suffix on the file, blob ID and Arc registration in the linked records. The storage payer was shared. This is not evidence of separate payer identities or permanent availability. Morse recorded the file, Walrus stores the ciphertext, and the public beacon controls release. These explorer links are evidence references, not additional browser RPC checks.

* Refunded round: [A file](https://suiscan.xyz/testnet/object/0x02dd2b483141defa25e758de414ae494c4a8a91dd403d74a9a74c8715063bc2d), [A certification](https://suiscan.xyz/testnet/tx/EuHgtkpKEPkjCYoJMUU5dDbrW6Apd2CQD1r3nWaRgpXR), [B certification](https://suiscan.xyz/testnet/tx/2mVHzShk1CinwU9Dj26KGk7TaGHtgeU9qHUMcd92uGpB), [Arc registrations](BROWSER-PARTIAL-REFUND.md).
* Separate award: [A certification](https://suiscan.xyz/testnet/tx/BfYwStAnMh7amHW7YmXJhux64zpxJoV4mDe3QRgMXYfz), [B certification](https://suiscan.xyz/testnet/tx/69v5VoVuwmSaJZEEc2kpcxD1SvWUb4SBo5ZXoZKTb47m), [Arc registrations](FRESH-BROWSER-ROUND.md).

## A round still open now

In **Check a round or prepare a rescue**, use only a trusted public Arc testnet Round v2 address. One quote must be recorded and both files must verify. The buyer, suppliers, round, token, router and simulation caller must be distinct. The browser requires pinned Round and Multicall3 code, a fresh tip, at least 90 seconds before expiry, a refused standalone settlement, a simulated opening and a successful exact batch with separately measured balance effects. It rechecks the state, code and exact batch at a fresh block before offering unsigned JSON. No approvals, arbitrary targets, partial successes, value transfers to the router, wallet connection or transaction broadcast. The token transfers inside the Round are the purpose of the request.

The request is not gas estimation, a signed transaction or an execution guarantee. Inspect it and recheck immediately before use. Another opener or expiry can make it revert. A signer with test gas would still be required. The demonstration does not include an actual new rescue on a live open round.
