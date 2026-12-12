# One visible price is not a winning bid

## Three distinct kinds of evidence

* **December 9, Arc testnet, no registrations.** Neither supplier registered in round `0x2877f3ff75740c58b6f77fbc15f30e1ef5166c99`. The [original refund at block 76497091](https://explorer.testnet.arc.io/tx/0xdc8d17052f6e1903f1e377506d6b838132d2371bd96fc9f2a9deae46130d6929) returned the full 0.10 test USDC. This is the empty case only.
* **December 10, Arc testnet, one opening.** Both offers were registered in round `0xad9969a2ba75ddccfdd122f1f0d3136161e79c61`. Only B opened. [The partial opening refund at block 76583657](https://explorer.testnet.arc.io/tx/0x72142f80da2f97f78b78c0640f6a3ad44208cb5d2f28d98f1a782e6888f60ebf) paid neither supplier and returned 0.10 to the buyer. See [the registration, opening and refund evidence](BROWSER-PARTIAL-REFUND.md). The missing opening was intentional, not proof of unavailable storage. This check never decrypts the expired unopened offer; its price is not asserted here.
* **Local boundary test.** The synthetic comparison below tests deliberately chosen prices, including a cheaper unopened A, at exact deadline boundaries. It is not a public transaction.

[The December 10 award](FRESH-BROWSER-ROUND.md) is a different real round. A fourth address opened B, then A, then settled. The browser replays the state after B opened and uses actual stored bytes to simulate A’s opening. The replay is not an additional purchase and does not establish deliberate interference.

## Local contract test


From proof/::

    forge test --offline --match-contract UnopenedLowerTest -vv
    forge test --offline --match-contract UnopenedLowerTest --json
    forge test --offline --fuzz-seed 0x01 -vv

Both branches use 100,000 six-decimal mock units in escrow (0.10); A commits 80,000 and B commits 100,000 before cutoff. Roster time windows use Quicknet round 34684132. Fixture locators, token, callers and time are synthetic. Neither test performs a live storage, beacon or network read. At open time, a separate caller opens B. At expiry minus one second the contract refuses finalization with just that bid: escrow remains 100,000 and no participant is paid. At expiry exactly, opening A is too late and finalization returns all 100,000 to sponsor; no subsequent finalization pays twice. In the control condition, opening A one second before expiry (same terms, commitments, amount and salts) instead pays A 80,000 and returns 20,000, even if finalization waits until expiry. That contrast rules out an invalid cheaper commitment as the reason for the refund.
