# Private supplier intake (Arc testnet only)

Node 22+; run npm ci and npm test. Obtain a trusted Round v2 contract address from the buyer through an independent channel; checking ABI/state is not authenticating the buyer or bytecode. The CLI reads one Arc testnet block consistently, enforces two distinct roster addresses, a registered-free slot, funded status, six-decimal test USDC and deadline/Quicknet agreement. The signed wallet is never requested. Supplier-entered prices are NOT wallet keys.

Supply one decimal USDC amount through private stdin. Do not put the amount in a shell argument/history or committed file. For example on macOS zsh, with public values ROUND and BIDDER set, the following asks without echo and uses shell builtins:
```zsh
IFS= read -rs 'BID?Bid in test USDC: '; print
print -r -- "$BID" | node supplier.cjs "$ROUND" "$BIDDER" ./buyer-terms.txt ./private-sealed-output
unset BID
```
The destination directory must not already exist. Outputs: bid.age (public ciphertext) and registration.json (public digest and binding metadata). Filename, size, roster and timing are not hidden. This CLI does not publish to Morse, register on Arc, request wallet access, or perform a complete new live round. The required buyer-terms.txt must be the exact nonblank UTF-8 bytes of the agreed scope. The CLI compares their Keccak-256 to the contract before reading a price and again before saving; a trailing newline, Unicode normalization or different line endings change the fingerprint. A mismatch is a stop, not a prompt to edit terms until they pass. Obtain the genuine file from the buyer independently. After Morse upload with permission, independently cold-read the blob and compare its byte SHA-256. Decode the canonical 43-character base64url Walrus blob ID to its actual 32 bytes, not a hash of the string. Before cutoff, the bidder wallet calls register(commitment,blob,ciphertextSha256) on the verified testnet round. Keep any supplied private price file outside source; do not transmit it. Reject if time is too close for upload and registration.
