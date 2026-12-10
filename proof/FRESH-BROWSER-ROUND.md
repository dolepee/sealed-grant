# Fresh browser round · 10 Dec 2026

Arc testnet contract `0xb3f2db75e7f7e71f3785c6773bfa9ff73f752865` · scope hash `0x8855fa1b2d4bd6fe93a736ac63343e676b665425da366aae55ea749ddc4419cd`. This is a synthetic accessibility review and a test advance, not payment for completed work.

The sponsor funded 0.10 test USDC. Two isolated supplier browser sessions opened the same temporary HTTPS invitation, each uploaded one encrypted quote through Morse, and each signed a separate Arc registration. Dedicated test signers drove this rehearsal; it was not a two-supplier MetaMask test. An independent opener used a local browser with live Arc/Morse reads and writes. The external test host was dismantled. The permanent preview performs read-only checks and does not accept new uploads.

| Step | Evidence |
| --- | --- |
| Escrow funded | [Arc transaction, block 76646912](https://explorer.testnet.arc.io/tx/0x841abd4a8f048b90aa88197e9b4af7ffda028f77bb816cff7dcbc66e9837efcd) |
| A registered | [Arc transaction, block 76647066](https://explorer.testnet.arc.io/tx/0xba757d9df82721c397a51889dfd9adad9bb24da5aa3eb1ed9df25644b7f87289) |
| B registered | [Arc transaction, block 76647203](https://explorer.testnet.arc.io/tx/0xc987908c0245f265faff1c5af790174e0a279acb8b64cf21b89c03f2c3347799) |
| B opened at 0.10 | [Arc transaction, block 76648729](https://explorer.testnet.arc.io/tx/0xf275845d8d82aad77b7085f9ad75ebac7258fa544a224b96c98e9c122d75220c) |
| A opened at 0.08 | [Arc transaction, block 76648973](https://explorer.testnet.arc.io/tx/0xc4d32c274f3c0fac7b852a85e7e18359f59d498d0aa894edcf7032abcb6a981d) |
| Award and buyer return | [Arc transaction, block 76649166](https://explorer.testnet.arc.io/tx/0xfa1056d718df3953a35027272e2963e75f10b1cc4f4be40c9dbda5b5a9e2b67f) |

| Slot | Morse/Walrus blob ID | Registered and retrieved SHA-256 |
| --- | --- | --- |
| A | `Tb8e4lh-fYLIBdXZgVKzcw2_wTuH1lnAx7B_NDz7GAI` | `0xe728826ab88d08cc31e35b7672e987fc41ddadfee9f9d7ea1a79ff8740de21be` |
| B | `mr8yKKphsOn3M3-ccRGTqX-4g2X2DxBOR2HeVbz6RvU` | `0xa23d0d33058b4dcb358cb9d410922eea423c95a4492cb8eac19078638167c576` |

After B opened on its own, no award was available. After A opened, settlement paid 0.08 test USDC to A, returned 0.02 to the buyer, and left zero in escrow. The two values are from the settlement transfer logs. Receipt checks independently compare the encrypted file with the Arc registration; they do not verify work delivery.
