# Complete synthetic BTG regtest walkthrough

Use BTG Core21.3 or the exact qualified Core revision listed in RC.md. Create a **new empty project-owned datadir**. Do not point these commands at an existing wallet, production node or another project's test instance. No wallet RPC is required: the SDK uses public deterministic test keys and mines directly to their scripts.

Put this file at `<new-datadir>/bitcoingold.conf`:

```ini
regtest=1
server=1
listen=0
discover=0
dnsseed=0
upnp=0
natpmp=0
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

From a clean consumer with the qualified unpublished package and example key dependencies installed:

```sh
BGOLD_RPC_URL=http://bgold-sdk-test:public-isolated-sdk-test-only@127.0.0.1:20443/ node node_modules/bgoldjs-lib/examples/regtest.cjs
```

The example mines to at least height2002 because Core21 regtest activates BTG rules at2000 and its second Equihash era at2001. It then mines distinct funding coinbases, matures them by101blocks, signs protected P2PKH and nativeP2WPKH spends with a10000sat fee each, checks Core acceptance and confirms them. Expected assertions include suffix41, exact fee10000, Core `allowed:true`, and at least one confirmation; printed transaction IDs depend on the newly mined blocks. Mining may take time. Do not substitute Bitcoin Core, whose replay-protection rules differ.

For the broader development regression, from the source checkout run `npm run test:core`. It tests the six protected sighash combinations across six standard forms, multisig offline signing/combining and Core PSBT interchange, negative controls and the protected SINGLE out-of-range case. This is an integration test, not a public-network broadcast tool. The Python/OpenSSL verifier in the coordinator workspace independently reconstructs recorded preimages and verifies Core-produced signatures.

Stop this exact owned node after testing:

```sh
bgold-cli -datadir=/absolute/path/to/new-datadir -regtest -rpcport=20443 stop
```

The candidate's publication, production deployment and real funds remain outside this walkthrough.
