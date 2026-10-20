/* Real BTG Core CLTV regression. Use only the project-owned, disconnected regtest node. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sdk = require(process.env.BGOLD_SDK_PATH || '../src/cjs/index.cjs');
const ecc = require('tiny-secp256k1');
const { ECPairFactory } = require('ecpair');
const ECPair = ECPairFactory(ecc);
const bytes = hex => Uint8Array.from(Buffer.from(hex, 'hex'));
const hex = value => Buffer.from(value).toString('hex');
const network = sdk.networks.bitcoingoldregtest;
const endpoint = new URL(process.env.BGOLD_RPC_URL || 'http://bgold-sdk-test:public-isolated-sdk-test-only@127.0.0.1:20443/');
assert.equal(endpoint.protocol, 'http:');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname), 'loopback RPC required');
const authorization = Buffer.from(`${decodeURIComponent(endpoint.username)}:${decodeURIComponent(endpoint.password)}`).toString('base64');
endpoint.username = endpoint.password = '';
async function rpc(method, ...params) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Basic ${authorization}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '1.0', id: 'bgold-cltv-test', method, params }),
    signal: AbortSignal.timeout(240000),
  });
  const body = await response.json();
  if (body.error) throw new Error(`${method}: ${JSON.stringify(body.error)}`);
  return body.result;
}

async function run() {
  assert.equal((await rpc('getblockchaininfo')).chain, 'regtest');
  assert.equal(await rpc('getconnectioncount'), 0, 'isolated regtest required');
  const keys = [0x11, 0x22].map(value => ECPair.fromPrivateKey(new Uint8Array(32).fill(value), { network }));
  const fundingKey = keys[0];
  const fundingPayment = sdk.payments.p2pkh({ pubkey: fundingKey.publicKey, network });
  const tip = await rpc('getblockcount');
  if (tip < 2002) await rpc('generatetoaddress', 2002 - tip, fundingPayment.address);
  const baseHeight = await rpc('getblockcount');
  const targetHeight = baseHeight + 106;
  const scriptPayment = sdk.payments.p2cltvms({
    locktime: targetHeight,
    m: 2,
    pubkeys: keys.map(key => key.publicKey),
    network,
  });
  const outputPayment = sdk.payments.p2sh({ redeem: scriptPayment, network });
  const fundingBlock = (await rpc('generatetoaddress', 1, outputPayment.address))[0];
  const block = await rpc('getblock', fundingBlock, 2);
  const rawFunding = await rpc('getrawtransaction', block.tx[0].txid, false, fundingBlock);
  const tx = sdk.Transaction.fromHex(rawFunding);
  const vout = tx.outs.findIndex(output => hex(output.script) === hex(outputPayment.output));
  assert.ok(vout >= 0, 'Core-funded P2SH CLTV output found');
  await rpc('generatetoaddress', 101, fundingPayment.address);

  const currentHeight = await rpc('getblockcount');
  assert.equal(targetHeight, currentHeight + 4);
  const psbt = new sdk.Psbt({ network });
  psbt.setLocktime(targetHeight);
  psbt.addInput({
    hash: tx.getId(),
    index: vout,
    sequence: 0xfffffffe,
    nonWitnessUtxo: bytes(rawFunding),
    redeemScript: scriptPayment.output,
  });
  psbt.addOutput({ address: fundingPayment.address, value: tx.outs[vout].value - 10_000n });
  psbt.signInput(0, keys[0]).signInput(0, keys[1]);
  assert.ok(psbt.validateSignaturesOfInput(0, (pubkey, hash, signature) => ecc.verify(hash, pubkey, signature)));
  psbt.finalizeInput(0);
  assert.ok(psbt.validateSignaturesOfInput(0, (pubkey, hash, signature) => ecc.verify(hash, pubkey, signature)));
  const rawSpend = psbt.extractTransaction().toHex();

  const premature = (await rpc('testmempoolaccept', [rawSpend]))[0];
  assert.equal(premature.allowed, false, JSON.stringify(premature));
  assert.match(premature['reject-reason'], /non-final|locktime/i);

  const lowerLocktime = sdk.Psbt.fromBase64(psbt.toBase64(), { network });
  lowerLocktime.setLocktime(targetHeight - 1);
  assert.throws(() => lowerLocktime.validateSignaturesOfInput(0, (pubkey, hash, signature) => ecc.verify(hash, pubkey, signature)), /below CLTV/);
  const wrongType = sdk.Psbt.fromBase64(psbt.toBase64(), { network });
  wrongType.setLocktime(500_000_000 + targetHeight);
  assert.throws(() => wrongType.validateSignaturesOfInput(0, (pubkey, hash, signature) => ecc.verify(hash, pubkey, signature)), /mismatched CLTV locktime type/);
  const finalSequence = sdk.Psbt.fromBase64(psbt.toBase64(), { network });
  finalSequence.setInputSequence(0, 0xffffffff);
  assert.throws(() => finalSequence.validateSignaturesOfInput(0, (pubkey, hash, signature) => ecc.verify(hash, pubkey, signature)), /final sequence/);

  await rpc('generatetoaddress', targetHeight - currentHeight, fundingPayment.address);
  const mature = (await rpc('testmempoolaccept', [rawSpend]))[0];
  assert.ok(mature.allowed, JSON.stringify(mature));
  assert.equal(await rpc('sendrawtransaction', rawSpend), sdk.Transaction.fromHex(rawSpend).getId());
  const confirmation = (await rpc('generatetoaddress', 1, fundingPayment.address))[0];
  const confirmed = await rpc('getrawtransaction', sdk.Transaction.fromHex(rawSpend).getId(), true, confirmation);
  assert.ok(confirmed.confirmations >= 1);

  const evidence = {
    status: 'passed',
    chain: 'regtest',
    tipBefore: currentHeight,
    targetHeight,
    prematureRejectReason: premature['reject-reason'],
    acceptedAtHeight: targetHeight + 1,
    txid: confirmed.txid,
    confirmation,
  };
  const evidencePath = process.env.BGOLD_CLTV_EVIDENCE || path.resolve(__dirname, '../../logs/btg-cltv-core.json');
  fs.writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(`Core accepted and confirmed future-height CLTV spend ${confirmed.txid}`);
  console.log(`Evidence: ${evidencePath}`);
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
