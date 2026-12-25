# BTG offline deposit and multisig withdrawal

This example uses the frozen `bgoldjs-lib` 7.0.0-rc.0 package and `@bitgo/sdk-coin-btg` 2.8.70 from BitGoJS v54.7.1. It derives a watch-only 2-of-3 P2WSH receive script, creates a withdrawal to a recipient plus wallet change, signs with two separate test keys, and checks the signatures with BitGo code.

The 10 December release used 2.8.69. The current comparison follows the published 2.8.70 package revision `4a4ab295`. Its README mistakenly imports `Btg` from the Litecoin package. Use `const { Btg } = require('@bitgo/sdk-coin-btg')` as in the runnable example. [BitGoJS release notes](https://github.com/BitGo/BitGoJS/releases/tag/v54.7.1) · [Published module source](https://github.com/BitGo/BitGoJS/tree/4a4ab295ef99c6b88c5fb70ecdd359adbb6661c7/modules/sdk-coin-btg)

All wallet material and default funds are public test fixtures. Never fund any address from this example.

## Install and run

Use Node.js 22.13 or later in the 22.x series, or Node.js 24. Run these commands from this checkout’s `exchange` directory.

```sh
npm ci --include=dev --ignore-scripts
npm test
```

`npm test` runs the synthetic offline withdrawal, the signer-policy regressions and a replay of the exact withdrawal that Bitcoin Gold Core confirmed. After installation these checks run offline. To print the withdrawal for the confirmed deposit, run `node example.cjs --funding-tx core-deposit.hex`. To mine a new deposit and spend it on your own test node, follow the real-node walkthrough. [Disconnected Core walkthrough](REGTEST.md)

The lockfile installs `bgoldjs-lib-7.0.0-rc.0.tgz` from this directory. It is the same 150,398-byte archive attached to the GitHub prerelease. Compare its SHA-256 with `bd7141498115f853ed6526b96d0c7b2b1fd6276820915f5d4b8be0509e2a47af`. [Release assets](https://github.com/MentalNomad/bgoldjs-lib/releases/tag/bgoldjs-lib-v7.0.0-rc.0)

## Wallet derivation and BitGo checks

The three wallet xpubs come from public BIP32 test roots seeded with 32 repetitions of `0x11`, `0x22`, and `0x33`. The wallet derives BitGo fixed-script paths `m/0/0/20/0` for deposits and `m/0/0/21/0` for change. The default transaction uses the BTG regtest address and script:

```text
deposit address: btgrt1qkkwtft0kxd7xd76n5puesnz363cs5yskwy9dlf5f0pvldl4shruqqa2edd
scriptPubKey:    0020b59cb4adf6337c66fb53a079984c51d4710a1216710adfa6897859f6feb0b8f8
```

The installed BitGo BTG module is mainnet-only, so it independently derives the matching `btg1...` mainnet-form address from mainnet-version xpubs. BitGo’s address decodes to the same scriptPubKey; the example re-encodes that script as `btgrt1...` for BTG regtest. It does not claim BitGo testnet support.

The example checks addresses with `Btg.deriveAddress` and verifies the combined SDK PSBT using `BitGoPsbt.verifySignature` from `@bitgo/wasm-utxo@5.30.2`, each root xpub and the BIP32 derivation data. It also parses the finalized raw transaction with `@bitgo/utxo-lib@11.25.3` and independently verifies each BTG SegWit-v0/ForkID signature against the funding script and amount. Both verifiers identify the first two wallet keys as signers. The Core replay checks the full signed transaction, including witness order.

The withdrawal spends one 50 BTG input, pays the recipient 10 BTG, returns 39.9999 BTG to the next BitGo chain and pays a 10,000 sat fee. It uses transaction version 2, locktime 0 and final input sequence `0xffffffff`, so it does not signal opt-in RBF. Both offline signers re-check the outpoint, funding transaction, input amount and scripts, recipient, change, fee, version, locktime, sequence and derivation records before signing.

## Use a real disconnected regtest funding transaction

The default funding transaction is synthetic and is not a mined UTXO. For node acceptance, provide a raw funding transaction hex file containing exactly one output to the deposit script above for exactly 5,000,000,000 satoshis. The output must be spendable (a coinbase output must be mature). The example finds the unique vout and refuses a missing, duplicated, or wrong-value deposit output.

```sh
node example.cjs --funding-tx ./funding.hex --raw-out ./withdrawal.hex
```

The JSON printed to stdout includes the funding txid and vout, deposit and change scripts, output amounts, fee, `rawWithdrawalHex`, withdrawal txid, and withdrawal wtxid. `--raw-out` also writes only the withdrawal hex, ready for a disconnected BTG regtest node’s `testmempoolaccept` or `sendrawtransaction`. The raw transaction remains offline until you explicitly submit it.

## Negative regressions

`npm test` also checks that a changed recipient amount, transaction version, locktime, or RBF sequence is rejected before a signer creates a signature; that a duplicate deposit output is rejected; and that BitGo verification rejects signatures if the recipient output or prevout amount changes.
