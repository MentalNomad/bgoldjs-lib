# bgoldjs-lib for Bitcoin Gold

This JavaScript and TypeScript SDK builds and signs Bitcoin Gold transactions. The exchange integration goal is to let an exchange derive a watch-only deposit address, recognize its funded output and pay a recipient with two independent signers. The example checks the result against BitGo’s BTG module. [Exchange walkthrough](exchange/README.md)

**Released package** — The MentalNomad GitHub prerelease distributes `bgoldjs-lib-7.0.0-rc.0.tgz` from SDK source `8bacee4`. Its SHA-256 is `bd7141498115f853ed6526b96d0c7b2b1fd6276820915f5d4b8be0509e2a47af`. The public npm registry still serves 5.2.0 under the bare package name as of 11 December 2026. [Release assets](https://github.com/MentalNomad/bgoldjs-lib/releases/tag/bgoldjs-lib-v7.0.0-rc.0) · [Qualification record](RC.md)

**Source under review** — This checkout includes the bitcoinjs-lib 7.0.5 compact-target check for Bitcoin-compatible `Block` and stricter numeric input checks for BTG targets. These changes postdate the archive. Use `BlockGold` for BTG headers. Its proof check enforces the selected era’s target limit and checks the Equihash solution when requested. Expected difficulty and chain context are separate checks. [Source provenance](docs/PROVENANCE.md)

## Build and test this checkout

Use Node.js 22.13 or later in the 22.x series, or Node.js 24. From the repository root, install the locked build dependencies, rebuild both module formats, and run the SDK suite.

```sh
npm ci --include=dev --ignore-scripts
npm test
npm run lint:tests
```

The exchange walkthrough has its own lockfile and tests the frozen GitHub archive with BitGo’s BTG coin package 2.8.70. It replays a confirmed regtest withdrawal offline and checks the exact witness bytes. [Run the exchange checks](exchange/README.md)

BTG signing uses ForkID79: protected ALL has preimage word `0x4f41` and DER signature suffix `0x41`. Supported network definitions are mainnet, Testnetv3 and isolated regtest, with legacy and SegWit-v0 single-key/multisig scripts, including the historical CLTV multisig helper. Taproot and public Bitcoin-only networks are outside the qualified BTG contract. Address prefixes alone do not supply replay protection.

## Install and run the examples

From a new consumer directory containing the downloaded tarball, install the SDK and the key packages used by its bundled examples.

```sh
npm init -y
npm install ./bgoldjs-lib-7.0.0-rc.0.tgz ecpair@3.0.2 bip32@5.0.1 tiny-secp256k1@2.2.5
node node_modules/bgoldjs-lib/examples/derive.cjs
node node_modules/bgoldjs-lib/examples/offline-multisig.cjs
```

Both examples use public deterministic test material. Never send coins to those keys or addresses. `derive.cjs` demonstrates a watch-only account and path `m/84'/156'/0'/0/0`. `offline-multisig.cjs` constructs a synthetic funding transaction, sends separate serialized PSBTs to two signers, combines their signatures, validates, finalizes and extracts a transaction with a 10,000 sat fee. The synthetic prevout cannot be spent on a real network.

For a complete real-node synthetic transaction walkthrough, follow [REGTEST.md](docs/REGTEST.md), then run:

```sh
BGOLD_RPC_URL=http://bgold-sdk-test:public-isolated-sdk-test-only@127.0.0.1:20443/ node node_modules/bgoldjs-lib/examples/regtest.cjs
```

PowerShell uses `$env:BGOLD_RPC_URL='http://bgold-sdk-test:public-isolated-sdk-test-only@127.0.0.1:20443/'` before the `node` command. The example verifies disconnected loopback regtest, mines and matures synthetic coins, builds P2PKH and P2WPKH PSBTs, signs offline, checks fees, asks Core for mempool acceptance, submits locally, mines confirmations and prints the transaction/block IDs.

## Modern APIs and validation

```js
const { Psbt, networks, payments } = require('bgoldjs-lib');
// ESM: import { Psbt, networks, payments } from 'bgoldjs-lib';
const psbt = new Psbt({ network: networks.bitcoingoldregtest });
```

Amounts are `bigint` satoshis. Bytes are `Uint8Array`; use `Buffer.from(bytes)` when a Node API specifically needs Buffer. Always supply a full authenticated `nonWitnessUtxo` for legacy spends; witness inputs may supply `witnessUtxo`, and when both appear they must agree. Fee calculations use actual inputs/outputs. The SDK does not infer whether an address is your change address: applications must verify output ownership and intended fee before authorizing signing.

A BTG finalizer/extractor requires an explicit ECDSA validator. Its callback is a trust boundary; an application must use a real reviewed verifier, such as:

```js
const ecc = require('tiny-secp256k1');
const valid = psbt.validateSignaturesOfAllInputs((pubkey, digest, signature) =>
  ecc.verify(digest, pubkey, signature));
if (!valid) throw new Error('Invalid signatures');
psbt.finalizeAllInputs();
const tx = psbt.extractTransaction();
```

Serialized PSBTs do not carry trusted validation state. After importing finalized PSBT bytes, validate signatures again before extraction. Final stacks, UTXOs and scripts are checked rather than trusting unrelated partial metadata. Protected NONE/SINGLE/ANYONECANPAY modes require an explicit signer allowlist; use the default protected ALL unless the application deliberately needs their weaker commitments.

Key generation/HD derivation use separate maintained `ecpair` and `bip32` factories with an ECC implementation. Always pass the BTG network to those external factories: their own defaults describe Bitcoin. No SDK fallback to insecure random bytes is provided. Node22/24 Windows/Linux and browser module support are selected targets; see RC.md for observed qualification results. The [browser setup](docs/BROWSER.md) includes the tested WASM build adapter and WebCrypto requirements.

The [API migration map](docs/API-MIGRATION.md) describes historical exports and breaking changes. [Source provenance](docs/PROVENANCE.md) records the original version pins, the subsequent Git and npm comparison, and the changes included in this checkout.
