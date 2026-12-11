# Confirm a deposit and withdrawal on BTG Core

The offline replay uses the raw 50 BTG regtest deposit from the release check. It locates the wallet output, rebuilds the withdrawal and compares its bytes, transaction ID and witness transaction ID with Core’s record. [Raw deposit](core-deposit.hex) · [Raw withdrawal](core-withdrawal.hex)

```sh
npm ci --include=dev --ignore-scripts
node check-core-vector.cjs
```

To receive a new deposit and spend it on your own node, start Bitcoin Gold Core 0.21.3 with a fresh test datadir. Create `bitcoingold.conf` inside that directory with these settings. Choose an unused local RPC port.

```ini
regtest=1
server=1
networkactive=0
listen=0
dnsseed=0
discover=0
[regtest]
connect=0
rpcbind=127.0.0.1
rpcallowip=127.0.0.1
rpcport=20443
```

Start Core with `bgoldd -datadir=/absolute/path/to/new-datadir`. In a second terminal, run the following from the checkout’s `exchange` directory and give the example the path to that node’s RPC cookie. Keep the adjacent `examples` directory available. Its mining helper requests up to 100 blocks at a time so slow machines can reach activation across multiple RPC calls.

```sh
export BGOLD_RPC_URL=http://127.0.0.1:20443/
export BGOLD_RPC_COOKIE=/absolute/path/to/new-datadir/regtest/.cookie
node regtest.cjs
```

Core mines through the BTG activation heights and signs a regular deposit transaction funded by two mature test coinbases. After the deposit confirms, the example reads its output script, value and confirmation count, then spends that outpoint with two wallet keys. It prints the funding and withdrawal block hashes, transaction IDs and fee. The one-confirmation policy and public keys are for this disconnected test. An exchange can use `(chain, txid, vout)` as its deposit ledger key and apply its own confirmation and reorganization policy.

Stop the test node with `bgold-cli -datadir=/absolute/path/to/new-datadir stop`. [Recorded Core result](core-result.json)
