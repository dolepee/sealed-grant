# Live sealed-offer verifier (no wallet)

For the two public, synthetic offers under Arc testnet contract 0x28e160b2fBa2eA1d5A55Ff1ab1c04eFfEA6F02C7. This tool does not accept a wallet, secrets, or recipient override. There is no upload, sign, fund, or send command. Install Node 22+ (tested on 26), npm, and Foundry cast. From a fresh folder:

    npm ci --ignore-scripts --no-audit --no-fund
    node verify.mjs --headers-only
    node verify.mjs

The first check does not decrypt; passing it is not proof of post-release opening. The second follows each registered locator from Arc to Morse on Walrus Testnet, checks its SHA-256, decodes the actual age tlock header, fetches the pinned public Quicknet beacon via tlock-js, decrypts and recomputes both typed commitments. The reference amounts are 80000 and 100000 micro test USDC. The app uses public Arc API, Morse/Sui/Walrus testnet infrastructure and the public drand network. Their availability is required. A failed live request is not proof that prior historical storage or payment did not happen. The independent offline cash receipt checks are a separate kit. Reading old public ciphertext now does not retroactively prove nobody learned an offer earlier by another route. Source/test scope is a prepaid synthetic fixed-scope award, not delivery verification.
