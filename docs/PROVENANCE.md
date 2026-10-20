# Source and package provenance

The integration starts from the latest publicly tagged stable bitcoinjs-lib
release observed at launch, **v7.0.1**, commit
`dc7f0673a8789afed0850ef4c49659d092c5b963`. The tag object is
`166648b802b29a5ed929365b4d0f457a6b83e4a0`. GitHub reports its signature as
verified; local GPG trust has not been independently established. Master is not
used as a moving dependency. Upstream MIT attribution is retained in LICENSE.

The npm registry reports 7.0.4, with gitHead
`acbdab6bab401254a6dca202b7ab4ad095296561`, but the public repository has no
corresponding tag and rejects a fetch of that commit. The reported package is
preserved as a reference, not represented as a verified source commit. Launch
metadata, tarballs and source comparisons are in the coordinator workspace's
logs/ and references/. Candidate freeze must repeat these checks. The stable
source decision remains provisional until qualification.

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

The BTG consensus reference is Core21.3 commit
`4ca55feaad7958d24593f0980aca20784eb54ebc`. Project-local copies of its existing
Linux binaries are used with a dedicated, disconnected synthetic regtest
datadir. Binary checksums and actual node rules are captured by the integration
checks. Core regtest has Taproot enabled, while this SDK deliberately supports
only qualified BTG ECDSA/SegWit-v0 behavior. Regtest acceptance cannot establish
public-network activation rules or replace authenticated prevout validation.

No package is published and no public release tag is created by this project.
