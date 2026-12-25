// Complete synthetic BTG walkthrough. Only disconnected loopback regtest is permitted.
// Start the dedicated node as described in docs/REGTEST.md before running this file.
const assert = require('node:assert/strict');
const mineRegtestBlocks = require('./mine-regtest.cjs');
const sdk = require('bgoldjs-lib');
const ecc = require('tiny-secp256k1');
const { ECPairFactory } = require('ecpair');
const key = ECPairFactory(ecc).fromPrivateKey(new Uint8Array(32).fill(0x11), { network: sdk.networks.bitcoingoldregtest });
const network = sdk.networks.bitcoingoldregtest;
const destination = sdk.payments.p2wpkh({ pubkey: key.publicKey, network });
const miner = sdk.payments.p2pkh({ pubkey: key.publicKey, network });
if (!process.env.BGOLD_RPC_URL) throw new Error('Set BGOLD_RPC_URL to the dedicated disconnected BTG regtest RPC URL');
const endpoint = new URL(process.env.BGOLD_RPC_URL);
assert.equal(endpoint.protocol, 'http:');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname), 'loopback RPC required');
const authorization = 'Basic ' + Buffer.from(`${decodeURIComponent(endpoint.username)}:${decodeURIComponent(endpoint.password)}`).toString('base64');
endpoint.username = endpoint.password = '';
async function rpc(method, ...params) {
  const response = await fetch(endpoint, { method: 'POST', headers: { Authorization: authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '1.0', id: 'bgold-sdk-example', method, params }), signal: AbortSignal.timeout(240000) });
  const reply = await response.json();
  if (reply.error) throw new Error(`${method}: ${JSON.stringify(reply.error)}`);
  return reply.result;
}
async function main() {
  const initial = await rpc('getblockchaininfo');
  assert.equal(initial.chain, 'regtest');
  assert.equal(await rpc('getconnectioncount'), 0, 'disconnected node required');
  await mineRegtestBlocks(rpc, 2002 - initial.blocks, miner.address);
  const results = [];
  for (const payment of [miner, destination]) {
    // Mine directly to the chosen script, then mature its synthetic coinbase.
    const fundingBlock = (await rpc('generatetoaddress', 1, payment.address))[0];
    const block = await rpc('getblock', fundingBlock, 2);
    const raw = await rpc('getrawtransaction', block.tx[0].txid, false, fundingBlock);
    const funding = sdk.Transaction.fromHex(raw);
    const index = funding.outs.findIndex(out => Buffer.from(out.script).equals(Buffer.from(payment.output)));
    assert.ok(index >= 0);
    await mineRegtestBlocks(rpc, 101, miner.address);
    const prevout = funding.outs[index];
    const input = { hash: funding.getId(), index, nonWitnessUtxo: funding.toBuffer() };
    if (payment === destination) input.witnessUtxo = prevout;
    const psbt = new sdk.Psbt({ network }).addInput(input)
      .addOutput({ address: destination.address, value: prevout.value - 10000n });
    const offline = sdk.Psbt.fromBase64(psbt.toBase64(), { network });
    offline.signInput(0, key); // Default protected ALL: preimage0x4f41, signature suffix0x41.
    assert.equal(offline.data.inputs[0].partialSig[0].signature.at(-1), 0x41);
    assert.ok(offline.validateSignaturesOfAllInputs((pubkey, hash, signature) => ecc.verify(hash, pubkey, signature)));
    offline.finalizeAllInputs();
    assert.equal(offline.getFee(), 10000n);
    const tx = offline.extractTransaction();
    const accept = (await rpc('testmempoolaccept', [tx.toHex()]))[0];
    assert.ok(accept.allowed, JSON.stringify(accept));
    assert.equal(await rpc('sendrawtransaction', tx.toHex()), tx.getId());
    const confirmedIn = (await rpc('generatetoaddress', 1, miner.address))[0];
    assert.ok((await rpc('getrawtransaction', tx.getId(), true, confirmedIn)).confirmations >= 1);
    results.push({ script: payment === miner ? 'P2PKH' : 'P2WPKH', txid: tx.getId(), feeSats: '10000', confirmedIn });
  }
  console.log(JSON.stringify({ network: 'BTG regtest', destination: destination.address, results }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
