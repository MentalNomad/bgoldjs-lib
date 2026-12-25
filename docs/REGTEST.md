# Complete synthetic BTG regtest walkthrough

Use Bitcoin Gold Core 0.21.3 or the exact qualified Core revision listed in RC.md. Create a **new empty project-owned datadir**. Do not point these commands at an existing wallet, production node or another project's test instance. The SDK uses public deterministic test keys and mines directly to their scripts.

Put this file at `<new-datadir>/bitcoingold.conf`:

```ini
regtest=1
server=1
networkactive=0
listen=0
discover=0
dnsseed=0
upnp=0
txindex=1
rpcuser=bgold-sdk-test
rpcpassword=public-isolated-sdk-test-only
[regtest]
rpcbind=127.0.0.1
rpcallowip=127.0.0.1
rpcport=20443
port=20444
connect=0
```

These credentials are public test data for a loopback-only synthetic node. Choose unused project-owned ports and adjust the URL if needed. Start the node with an absolute explicit datadir:

```sh
bgoldd -datadir=/absolute/path/to/new-datadir -printtoconsole=1
```

Install the GitHub release package and its example key dependencies in a clean consumer directory. [Installation instructions](../README.md)

```sh
BGOLD_RPC_URL=http://bgold-sdk-test:public-isolated-sdk-test-only@127.0.0.1:20443/ node node_modules/bgoldjs-lib/examples/regtest.cjs
```

The example mines to height 2002 if needed. Core 0.21.3 regtest activates BTG rules at height 2000 and its second Equihash era at 2001. It then mines distinct funding coinbases, waits 101 blocks for each to mature and signs protected P2PKH and native P2WPKH spends. It checks the signature suffix `0x41`, a fee of 10,000 sat per transaction, Core acceptance and at least one confirmation. Transaction IDs depend on the newly mined blocks.

The frozen GitHub archive requests the initial blocks in one call with a four-minute timeout. On a slow machine, use the source checkout after completing the build steps in the README. With the same `BGOLD_RPC_URL` set, run `node examples/regtest.cjs` from the repository root. This version requests at most 20 blocks at a time, including after the Equihash change.

For the broader development regression, keep `BGOLD_RPC_URL` set, set `BGOLD_CORE_EVIDENCE` to a writable JSON output path and run `npm run test:core` from the source checkout. It tests the six protected sighash combinations across six standard forms, offline multisig signing and combining, Core PSBT interchange, negative controls and the protected SINGLE out-of-range case.

Stop this exact owned node after testing:

```sh
bgold-cli -datadir=/absolute/path/to/new-datadir -regtest -rpcport=20443 stop
```
