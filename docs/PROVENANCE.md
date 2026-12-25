# Source and package provenance

## 11 December 2026 source review

The public v7.0.4 tag now resolves to the original npm Git revision. The
v7.0.5 tag and npm package agree on
`b1b8e77b0093ee46197f82cb538d006b885b60ce`. All 90 runtime and declaration
files in the integrity-checked package match that tag after line-ending
normalization. [Upstream changes](https://github.com/bitcoinjs/bitcoinjs-lib/compare/v7.0.4...v7.0.5)

This checkout carries the upstream Bitcoin `Block` parser and proof check,
including the earlier change to avoid copying the unparsed remainder for
each transaction. The upstream check rejects negative, zero and overflowing
targets. BTG’s separate `BlockGold` and LWMA decoder also require canonical
compact encoding. The SDK archive distributed on 10 December records the
earlier implementation. [October qualification and December prerelease](../RC.md)

## October 2026 source freeze

The integration starts from the latest publicly tagged stable bitcoinjs-lib
release observed at launch, **v7.0.1**, commit
`dc7f0673a8789afed0850ef4c49659d092c5b963`. The tag object is
`166648b802b29a5ed929365b4d0f457a6b83e4a0`. GitHub reports its signature as
verified; local GPG trust has not been independently established. Master is not
used as a moving dependency. Upstream MIT attribution is retained in LICENSE.

On 20 October the registry reported 7.0.4 with gitHead
`acbdab6bab401254a6dca202b7ab4ad095296561`. The corresponding Git tag and
commit were unavailable at that time. The integration used the publicly
verifiable 7.0.1 tag and reviewed the 7.0.4 package changes individually.

All 90 generated source/declaration files from the 7.0.1 published tarball match
the chosen tagged source after normalizing CRLF/LF. All 48 historical 5.2.0
published JavaScript source files match historical repository master
`4f0c09003ce01cd7157fae9a62293d62a199dd4d` after the same normalization. Historical
type files and material release-branch differences are separately inventoried
in the migration guide; this comparison does not claim declaration correctness.

The 7.0.4 published JavaScript differs from 7.0.1 in PSBT prevout/cache handling,
Merkle mutation detection, one block-parser allocation, and dependency minima.
The safety changes are inspected and adapted individually rather than trusting
an unavailable Git revision. Merkle mutation detection follows the published
7.0.4 MIT implementation: actual equal siblings at any level invalidate a
claimed transaction root; automatic padding of an odd last node does not.
Targeted ambiguity regressions cover both leaf and internal-tree mutations.

The historical release/feature branches were inspected rather than treating
master as the only API reference. The 3.3.3 release pin is
`8c8d24b721afe1558d22a4b5bc33bd84ac592887`; its older HDNode, ECSignature,
bufferutils and script-template exports are mapped in API-MIGRATION.md.
fixmultisigsegwit (`8cc1dda5e3d48d449f00cfa3719566eca6c153c6`) adds builder
state restoration from a transaction; solve-witness-signer
(`3734cdefd586044ed2723fa15c08f68a95caba99`) experiments with witness signing
and preserving script/redeem/witness information. Modern PSBT input metadata,
offline import and strict finalized-stack validation provide the maintained
replacement, exercised for legacy/native/nested multisig and mixed inputs.
p2cltvms (`fad9cc2bcd5f75496d0878e2919180884f5a1985`) contains the material
CLTV multisig helper also present on master; that API is preserved explicitly.
upgrade (`6e4737b50f5d5576589ed56eaa990263a82df251`) supplies earlier BTG
block/network/LWMA changes already represented by the master behavior map.
csv (`0806c61a44e0fa3d0096062759d665abf1b1e91c`) adds BIP68/BIP112 examples
and tests rather than a new root export; modern script/sequence operations
remain available without a new contextual chain-validation claim.

The repaired standalone tutorial reference is
BTCGPU/bgoldjs-lib-createTransactions commit
`b9f54b3d8feb7eb3e02c24e5396ad5ef6f0724d4`. Its floating ^3.3.3 dependency,
later PSBT calls and undefined input variables are replaced by complete
installed-package regtest and offline-multisig examples. The recommendation is
to supersede that repository with links to these maintained examples; no remote
tutorial repository was changed.

The BTG consensus reference is Core21.3 commit
`4ca55feaad7958d24593f0980aca20784eb54ebc`. Project-local copies of its existing
Linux binaries are used with a dedicated, disconnected synthetic regtest
datadir. Binary checksums and actual node rules are captured by the integration
checks. Core regtest has Taproot enabled, while this SDK deliberately supports
only qualified BTG ECDSA/SegWit-v0 behavior. Regtest acceptance cannot establish
public-network activation rules or replace authenticated prevout validation.

No package is published and no public release tag is created by this project.
