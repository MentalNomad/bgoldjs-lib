These header frames come from the coordinator's isolated BTG Core21.3 regtest
acceptance run at BTCGPU Core commit
`4ca55feaad7958d24593f0980aca20784eb54ebc`. They are deliberately local
regtest chain data: height 2000 uses Equihash 48,5 with `ZcashPoW`, while
heights 2001-2002 use Equihash 96,5 with `BgoldPoW`. The original node evidence
is retained in `integration/core21/regtest-header-fixtures.json` in the parent
project; the fixture source is not a public mainnet/testnet archive.

`mainnet-fork-lwma-context.json` is the selected 536199-536245 range from
BTCGPU Core21.3's independently archived mainnet DAA context in
`electrumg-upgrade/source/tests/data/btg-daa/mainnet-context.json`. Its source
SHA-256 and Core replay provenance are embedded in the JSON. The expected
fork retarget and hold values are the values retained by the Core21 context.
