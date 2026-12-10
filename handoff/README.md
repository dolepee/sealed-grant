# Receive a round, not a payment link

Work from a trusted copy of the source tree with Python 3.9+ and Foundry's cast on PATH. Sponsor: open round.html, enter real public addresses, a verified nonce, the common scope, budget and UTC deadlines. Save round.json and buyer-terms.txt. Give unchanged copies to each recipient; deliver the round.json SHA-256 fingerprint separately via a channel where they already know you. A fingerprint in the same message cannot authenticate its sender. These files contain public terms and addresses, never bidder prices.

Recipients can use the lower half of round.html offline to check the independently obtained fingerprint, exact original UTF-8 terms and their place on the roster. For a public state check use the entire checkout; from its root:

    python3 handoff/round_status.py round.json buyer-terms.txt --expect YOUR_INDEPENDENT_FINGERPRINT --offline
    python3 handoff/round_status.py round.json buyer-terms.txt --expect YOUR_INDEPENDENT_FINGERPRINT

The first re-derives the predicted contract, Keccak terms hash and actual beacon round, even if the invitation has since expired. Nothing onchain is checked in offline mode. The second verifies Arc testnet network, exact compiled runtime including immutable values, six-decimal token, current escrow balance and both registration/opening slots at one numbered block. It checks the block hash again before returning. A changed nonce, wrong contract or terms, unrecognized runtime, underfunded escrow, or RPC failure yields no verified next action. Before deployment it will **not** tell you to sign blindly. A successful capture is only a point-in-time public RPC observation, not proof of offchain availability, supplier identity, settled transfers, delivery or future execution. Use a fresh read immediately before any manual action. “Finish may refund” is not “refunded.”

Supplier kit preparation, buyer transaction signing, Morse upload and public readback, bidder registration, keeper verification/opens and finishing remain separate. A trusted human decides what to sign. Do not ask a bidder for a salt or plaintext price.

Run tests: `python3 -m unittest discover -s handoff`. Optional browser test: Node, playwright-core and a Chromium binary; set PLAYWRIGHT_CORE and CHROMIUM if not on defaults and run `node handoff/browser.test.cjs`.
