// Exercise a confirmed exchange deposit and withdrawal on a disconnected BTG Core node.
const assert = require('node:assert/strict');
const mineRegtestBlocks = require('../examples/mine-regtest.cjs');
const fs = require('node:fs');
const sdk = require('bgoldjs-lib');
const { ECPairFactory } = require('ecpair');
const { buildExchangeExample } = require('./example.cjs');

async function main() {
  assert.ok(process.env.BGOLD_RPC_URL, 'Set BGOLD_RPC_URL to the dedicated loopback regtest RPC URL');
  const url = new URL(process.env.BGOLD_RPC_URL);
  assert.equal(url.protocol, 'http:');
  assert.ok(['127.0.0.1', '[::1]'].includes(url.hostname), 'Use a numeric loopback RPC address');
  const credentials = process.env.BGOLD_RPC_COOKIE
    ? fs.readFileSync(process.env.BGOLD_RPC_COOKIE, 'utf8').trim()
    : decodeURIComponent(url.username) + ':' + decodeURIComponent(url.password);
  url.username = url.password = '';
  async function rpc(method, ...params) {
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(240000),
      headers: {
        Authorization: 'Basic ' + Buffer.from(credentials).toString('base64'),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id: 'exchange-regtest', method, params }),
    });
    const reply = await response.json();
    if (reply.error) throw new Error(method + ': ' + reply.error.message);
    return reply.result;
  }
  const chain = await rpc('getblockchaininfo');
  assert.equal(chain.chain, 'regtest');
  const net = await rpc('getnetworkinfo');
  assert.equal(net.networkactive, false, 'Start the dedicated node with networkactive=0');
  assert.equal(net.connections, 0);

  const network = sdk.networks.bitcoingoldregtest;
  const minerKey = ECPairFactory(require('tiny-secp256k1')).fromPrivateKey(Buffer.alloc(32, 0x11), { network });
  const miner = sdk.payments.p2pkh({ pubkey: minerKey.publicKey, network });
  await mineRegtestBlocks(rpc, 2002 - chain.blocks, miner.address);

  // Early regtest coinbases pay 50 BTG. Use two mature outputs owned by this test miner.
  const inputs = [];
  const prevouts = [];
  const minerScript = Buffer.from(miner.output).toString('hex');
  for (let h = 1; h < 150 && inputs.length < 2; h++) {
    const block = await rpc('getblock', await rpc('getblockhash', h), 2);
    const coinbase = block.tx[0];
    const out = coinbase.vout.find(v => v.value === 50 && v.scriptPubKey.hex === minerScript);
    if (!out) continue;
    const utxo = await rpc('gettxout', coinbase.txid, out.n);
    if (!utxo || !utxo.coinbase || utxo.confirmations < 101) continue;
    const input = { txid: coinbase.txid, vout: out.n };
    inputs.push(input);
    prevouts.push({ ...input, scriptPubKey: minerScript, amount: utxo.value });
  }
  assert.equal(inputs.length, 2, 'Start with a fresh test datadir so the example owns the early coinbases');

  async function confirm(raw) {
    const [acceptance] = await rpc('testmempoolaccept', [raw]);
    assert.equal(acceptance.allowed, true, JSON.stringify(acceptance));
    const txid = await rpc('sendrawtransaction', raw);
    const [block] = await rpc('generatetoaddress', 1, miner.address);
    const included = await rpc('getrawtransaction', txid, true, block);
    assert.equal(included.confirmations, 1);
    assert.equal(included.hex, raw);
    return { txid, wtxid: included.hash, block, confirmations: included.confirmations };
  }

  const { wallet } = await buildExchangeExample();
  const raw = await rpc('createrawtransaction', inputs, [
    { [miner.address]: '49.99990000' }, { [wallet.deposit.address]: '50.00000000' },
  ]);
  const signed = await rpc('signrawtransactionwithkey', raw, [minerKey.toWIF()], prevouts, 'ALL|FORKID');
  assert.equal(signed.complete, true);
  const funding = await confirm(signed.hex);
  const received = await rpc('gettxout', funding.txid, 1);
  assert.equal(received.scriptPubKey.hex, wallet.deposit.scriptPubKeyHex);
  assert.equal(received.value, 50);
  assert.equal(received.confirmations, 1);

  const payment = await buildExchangeExample(signed.hex);
  assert.equal(payment.funding.txid, funding.txid);
  assert.equal(payment.funding.vout, 1);
  const withdrawal = await confirm(payment.rawWithdrawalHex);
  assert.equal(withdrawal.txid, payment.withdrawalTxid);
  assert.equal(await rpc('gettxout', funding.txid, 1), null);
  console.log(JSON.stringify({ chain: chain.chain, funding, vout: 1, withdrawal, feeSats: payment.feeSats }, null, 2));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
