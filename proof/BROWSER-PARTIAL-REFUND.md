# Live browser rehearsal: keep escrow safe when one sealed offer is not opened

December 10, 2026, Arc testnet chain 5042002. [Round contract](https://explorer.testnet.arc.io/address/0xAd9969a2Ba75ddCcfdd122f1f0d3136161e79C61). A dedicated, synthetic fixed scope and faucet funds were used. The guest portal ran on localhost in isolated Chromium sessions. The test wallets were provided by a test harness; this was not a check of a production wallet extension or hosted service.

| Step | Public evidence |
| --- | --- |
| Buyer funded 0.10 test USDC | [Escrow funding](https://explorer.testnet.arc.io/tx/0x5c91bc63ece19db71122347deebe711330d3ec97217046009479c5a0fddd6191) |
| Supplier A sealed, uploaded to Morse/Walrus and registered | [Arc registration](https://explorer.testnet.arc.io/tx/0xc7e0e20609e5a4456778b8d9bd9c4bbe68f4b765e2d54a59adb2e1548e4f7090), Walrus ID `3Rhp_bADtazPzkDKYkRIgqMVEZsietQmfg7zmIfGGlk` |
| Supplier B did the same | [Arc registration](https://explorer.testnet.arc.io/tx/0xbcfa083adc3798e9504c17f2983ede512b2e144c0e8d005f84272cb313978f01), Walrus ID `E29xMl15evHUXd1XCHZgQdGLUqJePc0KxCvi-SrEEJw` |
| An independent opener opened only B, whose bid was 0.10 test USDC | [Opening transaction](https://explorer.testnet.arc.io/tx/0x1a738b117f77f9a160f84b426b7a7d85a40dd153808c1e8f46a4459df5845bbf) |
| A read-only attempt to settle explicitly reverted | Arc block 76583091, both commitments registered, A unopened, B opened to 100,000 micro test USDC, full escrow still present |
| An eligible caller refunded the sponsor after expiry | [Refund transaction](https://explorer.testnet.arc.io/tx/0x72142f80da2f97f78b78c0640f6a3ad44208cb5d2f28d98f1a782e6888f60ebf), block 76583657 |

The final receipt has one `Refunded(100000)` and an exact 100,000 micro test USDC transfer from round to sponsor, with no `Paid` event. The escrow balance is zero. A repeat settlement call explicitly reverted. The two browser receipts checked registered ciphertext hashes and the Quicknet header. The control deliberately did not submit the valid A opening: it demonstrates behavior when one opening is missing, not lost storage or broken cryptography. No mainnet assets were involved.
