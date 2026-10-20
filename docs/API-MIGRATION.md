# Historical API migration map

Scope: published bgoldjs-lib 5.2.0 (`references/historical-published/package`) and its source/tag history compared with modern bitcoinjs-lib 7.0.1. This is an inventory and migration recommendation; each implementation remains subject to candidate integration and qualification.

| Historical export or behavior | Decision | Modern direction |
|---|---|---|
| `address` | Preserve | Keep upstream address helpers; BTG network objects supply the proper prefixes/HRP. |
| `bip32`, `BIP32Interface` | Preserve/adapt | Use current `bip32` package and `Uint8Array` APIs; retain coin type 156 in examples. |
| 3.3.3 `HDNode` | Adapt | Use `BIP32Factory(ecc)` from `bip32`; migrate `HDNode.fromSeedBuffer` to `bip32.fromSeed` and keep the BTG network explicit. |
| `crypto` | Preserve | Keep the upstream hash primitives and byte-array return types. |
| `ECPair`, `ECPairInterface`, `Signer`, `SignerAsync` | Adapt | Use the separately maintained `ecpair` package; document its factory/ECC initialization and async signer contracts. |
| `networks`, `Network` | Adapt | Preserve BTG mainnet, Testnetv3 and regtest identity. Keep consensus-era params typed by this SDK, not imported from the abandoned Equihash package. |
| `payments`, `Payment`, `PaymentCreator`, `PaymentOpts`, `Stack`, `StackElement` | Preserve/adapt | Retain modern upstream payment constructors and types; BTG support is network-dependent, not a different script system. |
| `payments.p2cltvms` | Preserve/adapt | Construct and parse CLTV-prefixed multisig payments using modern `Uint8Array`/`p2ms` validation. `Payment.locktime` is an optional checked UInt32; parsed locktime must be canonical and match supplied metadata. PSBT recognizes and finalizes legacy P2SH, native P2WSH and nested P2SH-P2WSH forms with ForkID79 validation. Transaction locktime type/value and non-final sequence are enforced; actual chain maturity remains a Core decision. |
| `script`, `opcodes`, `OpCode` | Preserve | Use upstream script operations and byte arrays. |
| 3.3.3 `ECSignature`, `script` template properties, `bufferutils` | Adapt | Use `script.signature.encode/decode` for compact-signature/DER+sighash conversion, maintained ECC verification, and `payments` constructors for script templates. Byte reading/writing is available through the existing `src/bufferutils` subpath; it is no longer a root export. |
| `lwma` namespace / `calcNextBits` | Preserve/adapt | Preserve public calculator and config fields using checked `bigint` target math, including the Equihash fork's initial 100x target reduction and 45-block hold when configured. `BlockGold` selects optional legacy LWMA parameters before that fork. Caller must supply the contiguous preceding window for ordinary retargets; this is not full contextual consensus validation. |
| `Block` | Preserve upstream | Ordinary Bitcoin-format block parser remains available for Bitcoin serialization; it is not a BTG block parser. |
| `BlockGold` | Adapt | Dedicated BTG extended-header parser/serializer, legacy-header hash mode, configured pre/post-BTG proof-of-work limit checks, Equihash proof verification and LWMA check. Independently sourced fixtures cover both proof eras. |
| `equihashjs-verify` transitive `Equihash` and `networks` | Replace | Do not retain the floating archived Git dependency. Use the narrow `verifyEquihash` proof-only adaptation of BTCGPU Core21's MIT-licensed verifier with `@noble/hashes` BLAKE2b; configure the historical 200,9/ZcashPoW and post-fork 144,5/BgoldPoW eras explicitly. |
| `Psbt`, `PsbtTxInput`, `PsbtTxOutput` | Adapt | Keep upstream PSBT and modern input/output types. BTG ForkID signing and prevout/fee protections are implemented as narrow SDK adapters. |
| `Transaction` | Adapt | Keep current transaction class and bigint-valued amounts. Preserve the BTG ForkID79 digest/signature behavior through explicit APIs. |
| `TransactionBuilder` | Adapt | The modern upstream removed the class; use `Psbt` for transaction construction/signing and follow the SDK's PSBT migration examples. No `TransactionBuilder` compatibility class is exported. |
| Legacy `BlockGold` parsing/hash/target APIs | Adapt | `fromBuffer`, `fromHex`, `toBuffer`, `toHex`, `byteLength`, `calculateTarget`, `getHash`, `getId`, `getUTCDate`, and `weight` map to `BlockGold`. Serialization keeps the historical `legacy` argument and adds a final `allowWitness` argument; `byteLength` keeps the historical `(headersOnly, allowWitness, legacy)` order. `checkProofOfWork(validateSolution, network)` validates the configured Equihash proof after target comparison when requested and applicable to the configured proof era. |
| Legacy merkle/witness helpers | Adapt | `BlockGold.calculateMerkleRoot`, `getWitnessCommit`, `hasWitnessCommit`, `hasWitness`, and `checkTxRoots` preserve the useful behavior and detect duplicate sibling mutation, including in witness trees. |

## Material behavior and breaking changes

Modern bitcoinjs-lib uses `Uint8Array`, bigint output values and ESM/CJS entry points. Historical consumers expecting Node `Buffer`, number amounts, `TransactionBuilder`, or implicit historical signing defaults need explicit conversion/migration. BTG address parsing does not make an ordinary Bitcoin signature safe for BTG; transaction signing remains tied to ForkID79.

The old package wired `equihashjs-verify` from a floating Git `master` dependency. Its historical `BlockGold.checkProofOfWork(validateSolution, network)` also returned target-only success when proof checking was disabled or before the BTG proof fork. The maintained API always checks the canonical compact target against the network's required `powLimit` or `powLimitLegacy` (both 0x-prefixed uint256 hex strings) and the block hash against that target. When requested and applicable, it also checks Equihash solution width, index decoding/order/uniqueness, every byte of each collision, and the final zero hash using Core21's BTG header/personalization rules. Generic bounded parameters include Core regtest's 48,5 and 96,5 transitions.

For LWMA networks configured with `equihashForkHeight`, `calcNextBits` also applies Core's 100x target reduction at the fork (capped by `powLimit`) and holds that result through the first 45 forked blocks before resuming LWMA. It still does not perform full contextual chain validation.

Historical export inventory source: `references/historical-published/package/src/index.js`, `.d.ts` files and `package.json`; historical source: `references/historical/ts_src/index.ts`. Published artifact is pinned as package version 5.2.0. Current upstream base is the local 7.0.1 `source` checkout at the integration base recorded in Git.

## Key and transaction migration

Old code used `bgold.ECPair.fromWIF(wif, network)` and `bgold.bip32.fromSeed(seed,
network)`. Initialize the maintained external factories explicitly:

```js
const bgold = require('bgoldjs-lib');
const ecc = require('tiny-secp256k1');
const ECPair = require('ecpair').ECPairFactory(ecc);
const bip32 = require('bip32').BIP32Factory(ecc);
const network = bgold.networks.bitcoingold;
// wif and seed are application inputs; no real secrets belong in examples.
const key = ECPair.fromWIF(wif, network);
const account = bip32.fromSeed(seed, network).derivePath("m/84'/156'/0'");
```

Replace `new TransactionBuilder(network)`, `addInput`, `addOutput`, `sign`, and
`build` with `new Psbt({ network })`, authenticated UTXO-bearing `addInput`,
bigint-valued `addOutput`, `signInput`, signature validation,
`finalizeAllInputs`, and `extractTransaction`. Complete examples live in
examples/regtest.cjs and examples/offline-multisig.cjs. The latter also shows
the byte-level boundary between independent offline signers. Importing a
finalized PSBT requires fresh validation before extraction.

Replace number values such as `100000` with `100000n`; do not convert untrusted
decimal coin amounts through floating-point numbers. Use `Buffer.from(bytes)`
to obtain Node Buffer functionality and `Buffer.from(bytes).toString('hex')`
for hex output; Uint8Array.toString() is not a hex encoder. The SDK's low-level
`hashForGoldSignature(index, script, amount, suffix)` takes bigint amounts and
one protected suffix; do not pass the full 0x4f41 word as the suffix.

PSBT serialization now requires exact BIP174 map counts and canonical lengths.
The pinned bip174 dependency's phantom empty maps for zero inputs/outputs are
removed on SDK serialization. Historical incomplete PSBTs containing extra
empty map separators must be rebuilt with the required input/output maps;
arbitrary trailing bytes are rejected rather than discarded.

For `payments.p2cltvms({ locktime, m, pubkeys, network })`, wrap the returned
script in P2SH, P2WSH or nested P2SH-P2WSH as before. Set the PSBT transaction's
locktime to at least that operand and each spending input's sequence below
0xffffffff before signing. Height operands are below 500000000; larger operands
are timestamps, and the transaction locktime must have the same type. The SDK
checks those BIP65 constraints and current signatures. It permits an offline
transaction whose valid locktime is in the future; Core determines maturity
against actual chain state. Multisig construction requires integer thresholds
and key counts satisfying 1 <= m <= n <= 20.
