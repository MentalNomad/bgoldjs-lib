# BTG testnet-v3 header fixtures

Copied byte-for-byte from `D:/Code/review/btg-core31/evidence/history-readiness/testnet-v3-archive-02`:

| Local file | Archive file | Height | Archive block ID |
|---|---|---:|---|
| `testnet-v3-height-0.hex` | `header-0-00000000e0781ebe-record0.hex` | 0 | `00000000e0781ebe24b91eedc293adfea2f557b53ec379e78959de3853e6f9f6` |
| `testnet-v3-height-6048.hex` | `header-6048-000091d191c0a1e2-record6045.hex` | 6048 | `000091d191c0a1e2c576d602d1cb8ca370449ebd71a34476aaca20dec8bc424d` |
| `testnet-v3-height-14300.hex` | `header-14300-0004171c096c6a77-record14292.hex` | 14300 | `0004171c096c6a77949455d57399f2c9eeadec83bbe4307cf7db00b2369da39a` |
| `block-14300.bin` | `block-14300-0004171c096c6a77-record14292.bin` | 14300 | `0004171c096c6a77949455d57399f2c9eeadec83bbe4307cf7db00b2369da39a` |

The archive's `inspection.json` records the header/block lengths, hashes, target bits, times,
solution sizes and ancestry observations. Heights 0, 6048, and 14300 cover pre-Equihash,
Equihash 200,9, and Equihash 144,5. This evidence is not a checkpoint or bootstrap trust anchor.
The full block is 2932 bytes; its inspection-record SHA-256 is
`26d3da8a5210078c3ee6a4f58c5c3de8a8f9b39cfaf1fb8e1995e28b9ebc363d`.
