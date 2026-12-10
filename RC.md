# bgoldjs-lib 7.0.0-rc.0 release qualification

The GitHub prerelease distributes the SDK package qualified on 20 October 2026. The release branch adds an exchange example, an updated development lock and the 10 December interoperability checks. Install the attached tarball or use the identical copy in the exchange example. [GitHub prerelease](https://github.com/MentalNomad/bgoldjs-lib/releases/tag/bgoldjs-lib-v7.0.0-rc.0) · [Exchange example](exchange/README.md)

| Release input | Identity |
| --- | --- |
| Qualified SDK source | [`8bacee4191f772e5549b1f4a88958e0b34bc417f`](https://github.com/MentalNomad/bgoldjs-lib/commit/8bacee4191f772e5549b1f4a88958e0b34bc417f) |
| npm-format archive | `bgoldjs-lib-7.0.0-rc.0.tgz` (150,398 bytes) |
| SHA-256 | `bd7141498115f853ed6526b96d0c7b2b1fd6276820915f5d4b8be0509e2a47af` |
| npm integrity | `sha512-kfEQ3yAB9EIWZWCWggHAgiZ4Nd+FyeWcwrE6KANAQyGMnF+8Ai89veDX7FuuaSVv9sH7I58HQVHYXKN8to9GvA==` |
| BTG Core oracle | [Core 0.21.3 source `4ca55fe`](https://github.com/BTCGPU/BTCGPU/commit/4ca55feaad7958d24593f0980aca20784eb54ebc) |
| BitGoJS reference | [v54.7.0, `0344a4f`](https://github.com/BitGo/BitGoJS/releases/tag/v54.7.0), with [`@bitgo/sdk-coin-btg` 2.8.69](https://www.npmjs.com/package/@bitgo/sdk-coin-btg/v/2.8.69) |

The archive has 150 regular files. All 137 compiled runtime and declaration files match the qualified Git commit byte for byte. Running `npm pack --ignore-scripts` again on 10 December in the retained Windows qualification checkout reproduced the archive’s SHA-256. Use the pinned archive for identical installation input across platforms. The archive’s embedded README and private package manifest describe the October handoff. The fork README gives the release download and current signing-helper version.

## SDK and transaction checks

- The December clean build and test run on Windows Node 24.22.1 passed all 2,788 tests. Coverage was 97.03% of lines, 89.25% of branches and 97.82% of functions. Rebuilding produced the committed runtime and declarations.
- The October disconnected Core qualification covered six payment forms across six protected sighash modes, six PSBT exchanges with Core, 60 negative controls and 18 additional CLTV cases. An independent Python/OpenSSL verifier matched 36 Core digests and 54 signatures. [Core test harness](test/btg-core.cjs) · [Transaction fixtures](test/fixtures/btg-core21-signatures.json)
- The December clean consumer ran the bundled derivation and offline multisig examples on Windows Node 22.23.4 and 24.22.1 using `tiny-secp256k1` 2.2.5. Headless Chrome 158.0.8127.108 passed the secure randomness, multisig, address and two Equihash-era checks. The October package qualification also covered Node 22 and 24 on Linux. [Browser check](test/browser-smoke.cjs)

The BTG contract covers mainnet, Testnetv3 and regtest address encodings, with ForkID 79 ECDSA for legacy and SegWit v0 spends. Protected ALL commits to `0x4f41` and signatures end in `0x41`. On-chain acceptance evidence comes from disconnected regtest. Applications supply their own deposit confirmation policy, authenticated prevouts, output authorization and signing keys. [API migration guide](docs/API-MIGRATION.md)

## Exchange deposit and multisig withdrawal

The example derives a native SegWit two-of-three wallet from three public extended keys. BitGo’s `Btg` module uses mainnet address encoding. Decoding its deposit address gives the same 34-byte output script as the SDK’s watch-only wallet. The Core test encodes that script with the `btgrt` regtest prefix.

On disconnected Core 0.21.3, two mature synthetic coinbases funded a regular transaction. Core mined the 50 BTG deposit at height 2003, and `gettxout` returned the expected script and amount at output 1. The checked-in file contains that confirmed deposit transaction. [Raw deposit](exchange/core-deposit.hex)

BitGo’s `@bitgo/wasm-utxo` 5.30.2 verified the combined PSBT signatures for the first two wallet xpubs. The third key had no signature. The example also checks the finalized spend with `@bitgo/utxo-lib` 11.25.3. Core accepted the withdrawal into its mempool and mined it at height 2004. It paid 10 BTG to the recipient, returned 39.9999 BTG to the wallet and charged 10,000 satoshis. The offline replay compares Core’s transaction ID and witness transaction ID, which covers the signature bytes. [Core result](exchange/core-result.json) · [Replay and live regtest instructions](exchange/REGTEST.md)

## Dependencies at release

The 10 December npm audit reported zero advisories for the SDK runtime and for a clean consumer with the documented signing helpers. The fork uses `tiny-secp256k1` 2.2.5 and updates the development lock to `cross-spawn` 7.1.2 and `serialize-javascript` 7.1.5. The full SDK development audit still flags 12 moderate package entries involving `glob` and `minimatch` in build or test tools. It reports zero high or critical entries. [Signing helper advisory](https://github.com/advisories/GHSA-hj9c-qx2w-g7mh)

The exchange comparison has its own lockfile. Its full audit lists 17 low-severity package entries tracing to a single advisory for the transitive BitGo dependency `elliptic`. npm lists no available fix for those paths. The SDK tarball has no BitGo dependency. [Exchange dependency lock](exchange/package-lock.json) · [elliptic advisory](https://github.com/advisories/GHSA-848j-6mx2-7j84)
