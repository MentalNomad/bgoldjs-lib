/* Real BTG Core regression. All keys are public synthetic test data.
 * Run only against the dedicated disconnected regtest node documented in docs.
 * Core independently signs each ordinary case and verifies every SDK spend.
 */
const assert = require('node:assert/strict');
const mineRegtestBlocks = require('../examples/mine-regtest.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const sdk = require(process.env.BGOLD_SDK_PATH || '../src/cjs/index.cjs');
const ecc = require('tiny-secp256k1');
const { ECPairFactory } = require('ecpair');
const ECPair = ECPairFactory(ecc);
const hex = bytes => Buffer.from(bytes).toString('hex');
const bytes = text => Uint8Array.from(Buffer.from(text, 'hex'));
const network = sdk.networks.bitcoingoldregtest;
const endpoint = new URL(process.env.BGOLD_RPC_URL || 'http://bgold-sdk-test:public-isolated-sdk-test-only@127.0.0.1:20443/');
assert.equal(endpoint.protocol, 'http:');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname), 'loopback RPC required');
const auth = Buffer.from(`${decodeURIComponent(endpoint.username)}:${decodeURIComponent(endpoint.password)}`).toString('base64');
endpoint.username = endpoint.password = '';
async function rpc(method, ...params) {
  const response = await fetch(endpoint, {
    method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '1.0', id: 'bgold-sdk-test', method, params }),
    signal: AbortSignal.timeout(240000),
  });
  const body = await response.json();
  if (body.error) throw new Error(`${method}: ${JSON.stringify(body.error)}`);
  return body.result;
}
const records = { started: new Date().toISOString(), cases: [], negatives: [], independent: [] };
const evidencePath = process.env.BGOLD_CORE_EVIDENCE || path.resolve(__dirname, '../../logs/btg-core-acceptance.json');
function saveEvidence() {
  fs.writeFileSync(evidencePath, JSON.stringify(records, null, 2) + '\n');
}
const keys = [0x11, 0x22].map(n => ECPair.fromPrivateKey(new Uint8Array(32).fill(n), { network }));
const pubkeys = keys.map(key => key.publicKey);
const offlineExchanges = new WeakMap();
const p = sdk.payments;
function payment(kind) {
  switch (kind) {
    case 'p2pkh': return p.p2pkh({ pubkey: pubkeys[0], network });
    case 'p2wpkh': return p.p2wpkh({ pubkey: pubkeys[0], network });
    case 'p2sh-p2wpkh': return p.p2sh({ redeem: payment('p2wpkh'), network });
    case 'p2sh-multisig': return p.p2sh({ redeem: p.p2ms({ m: 2, pubkeys, network }), network });
    case 'p2wsh-multisig': return p.p2wsh({ redeem: p.p2ms({ m: 2, pubkeys, network }), network });
    case 'p2sh-p2wsh-multisig': return p.p2sh({ redeem: payment('p2wsh-multisig'), network });
    default: throw new Error('unknown test payment');
  }
}
function scripts(kind, pay) {
  const data = {};
  if (kind.startsWith('p2sh')) data.redeemScript = pay.redeem.output;
  if (kind === 'p2wsh-multisig') data.witnessScript = pay.redeem.output;
  if (kind === 'p2sh-p2wsh-multisig') data.witnessScript = pay.redeem.redeem.output;
  return data;
}
const miner = payment('p2pkh');
async function funding(kind) {
  const pay = payment(kind);
  const blockhash = (await rpc('generatetoaddress', 1, pay.address))[0];
  const block = await rpc('getblock', blockhash, 2);
  const raw = await rpc('getrawtransaction', block.tx[0].txid, false, blockhash);
  const tx = sdk.Transaction.fromHex(raw);
  const vout = tx.outs.findIndex(out => hex(out.script) === hex(pay.output));
  assert.ok(vout >= 0);
  return { kind, pay, raw, txid: tx.getId(), index: vout, output: tx.outs[vout], ...scripts(kind, pay) };
}
function makePsbt(inputs, flag, outputCount = 1) {
  const psbt = new sdk.Psbt({ network });
  psbt.setVersion(2);
  for (const f of inputs) {
    const data = { hash: f.txid, index: f.index, sequence: 0xfffffffd, nonWitnessUtxo: bytes(f.raw), sighashType: flag };
    if (f.kind.includes('w')) data.witnessUtxo = f.output;
    if (f.redeemScript) data.redeemScript = f.redeemScript;
    if (f.witnessScript) data.witnessScript = f.witnessScript;
    psbt.addInput(data);
  }
  const total = inputs.reduce((sum, f) => sum + f.output.value, 0n);
  const amount = total - 10000n;
  for (let i = 0; i < outputCount; i++) {
    const value = i === 0 ? amount - BigInt(outputCount - 1) * 1000n : 1000n;
    psbt.addOutput({ address: payment('p2wpkh').address, value });
  }
  return psbt;
}
function validate(psbt) {
  assert.ok(psbt.validateSignaturesOfAllInputs((pubkey, hash, sig) => ecc.verify(hash, pubkey, sig)));
}
function sign(psbt, inputs, flag) {
  // Independent devices exchange serialized PSBTs. Neither cosigner sees the other's key.
  const a = sdk.Psbt.fromBase64(psbt.toBase64(), { network });
  const b = sdk.Psbt.fromBase64(psbt.toBase64(), { network });
  inputs.forEach((f, i) => {
    a.signInput(i, keys[0], [flag]);
    if (f.kind.includes('multisig')) b.signInput(i, keys[1], [flag]);
  });
  const combined = sdk.Psbt.fromBase64(a.toBase64(), { network });
  if (inputs.some(f => f.kind.includes('multisig'))) combined.combine(b);
  validate(combined);
  offlineExchanges.set(combined, [a.toBase64(), b.toBase64()]);
  return combined;
}
function corePrevouts(inputs) {
  return inputs.map(f => ({ txid: f.txid, vout: f.index, scriptPubKey: hex(f.output.script),
    amount: Number(f.output.value) / 1e8,
    ...(f.redeemScript ? { redeemScript: hex(f.redeemScript) } : {}),
    ...(f.witnessScript ? { witnessScript: hex(f.witnessScript) } : {}) }));
}
const sighashes = [[0x41, 'ALL|FORKID'], [0x42, 'NONE|FORKID'], [0x43, 'SINGLE|FORKID'],
  [0xc1, 'ALL|FORKID|ANYONECANPAY'], [0xc2, 'NONE|FORKID|ANYONECANPAY'], [0xc3, 'SINGLE|FORKID|ANYONECANPAY']];
async function allowed(raw) {
  const result = (await rpc('testmempoolaccept', [raw]))[0];
  assert.ok(result.allowed, JSON.stringify(result));
  return result;
}
async function rejected(raw, label) {
  const result = (await rpc('testmempoolaccept', [raw]))[0];
  assert.equal(result.allowed, false, `${label} unexpectedly accepted`);
  records.negatives.push({ label, reason: result['reject-reason'] });
}
function mutateSignature(tx, mutation) {
  const modified = sdk.Transaction.fromHex(tx.toHex());
  let changed = false;
  function map(stack) { return stack.map(item => {
    if (!changed && item instanceof Uint8Array && item.length > 8 && item[0] === 0x30) {
      changed = true; return mutation(Uint8Array.from(item));
    }
    return item;
  }); }
  for (const input of modified.ins) {
    if (input.witness.length) input.witness = map(input.witness);
    else input.script = sdk.script.compile(map(sdk.script.decompile(input.script)));
  }
  assert.ok(changed, 'signature found for mutation');
  return modified.toHex();
}
async function run() {
  assert.ok(network && network.bech32 === 'btgrt', 'BTG regtest network required');
  assert.equal((await rpc('getblockchaininfo')).chain, 'regtest');
  assert.equal(await rpc('getconnectioncount'), 0);
  records.node = await rpc('getnetworkinfo');
  try { records.revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8' }).trim(); }
  catch { records.revision = 'installed-package'; }
  const height = await rpc('getblockcount');
  await mineRegtestBlocks(rpc, 2002 - height, miner.address);
  const forms = ['p2pkh', 'p2wpkh', 'p2sh-p2wpkh', 'p2sh-multisig', 'p2wsh-multisig', 'p2sh-p2wsh-multisig'];
  const funds = [];
  for (const form of forms) funds.push(await funding(form));
  const mixed = [await funding('p2pkh'), await funding('p2wpkh')];
  const edge = [await funding('p2wpkh'), await funding('p2wpkh')];
  await mineRegtestBlocks(rpc, 101, miner.address);
  for (const f of funds) {
    let broadcast;
    for (const [flag, name] of sighashes) {
      const unsigned = makePsbt([f], flag);
      const unsignedHex = hex(unsigned.data.globalMap.unsignedTx.toBuffer());
      const independent = await rpc('signrawtransactionwithkey', unsignedHex, keys.map(k => k.toWIF()), corePrevouts([f]), name);
      assert.ok(independent.complete, JSON.stringify(independent));
      await allowed(independent.hex);
      const scriptCode = f.witnessScript ||
        (f.kind.includes('wpkh') ? payment('p2pkh').output : f.redeemScript || f.output.script);
      const unsignedTx = sdk.Transaction.fromHex(unsignedHex);
      const digest = unsignedTx.hashForGoldSignature(0, scriptCode, f.output.value, flag);
      const coreTx = sdk.Transaction.fromHex(independent.hex);
      const coreStack = coreTx.ins[0].witness.length
        ? coreTx.ins[0].witness : sdk.script.decompile(coreTx.ins[0].script);
      const coreSignatures = coreStack.filter(item => item instanceof Uint8Array && item[0] === 0x30 && item.length > 8);
      assert.equal(coreSignatures.length, f.kind.includes('multisig') ? 2 : 1);
      coreSignatures.forEach((sig, i) => {
        const decoded = sdk.script.signature.decode(sig);
        assert.equal(decoded.hashType, flag);
        assert.ok(ecc.verify(digest, pubkeys[i], decoded.signature), 'independent Core signature verifies against SDK digest');
      });
      const signed = sign(unsigned, [f], flag);
      const partials = signed.data.inputs[0].partialSig;
      assert.ok(partials.every(s => s.signature[s.signature.length - 1] === flag));
      if (flag === 0x41) {
        const coreCombined = await rpc('combinepsbt', offlineExchanges.get(signed));
        const coreFinalized = await rpc('finalizepsbt', coreCombined, false);
        assert.ok(coreFinalized.complete, `${f.kind}: Core PSBT finalizer incomplete`);
        const returned = sdk.Psbt.fromBase64(coreFinalized.psbt, { network });
        validate(returned);
        const coreExchangeRaw = returned.extractTransaction().toHex();
        await allowed(coreExchangeRaw);
        records.cases.push({ form: f.kind, interchange: 'SDK offline signers -> Core combine/finalize -> SDK validate/extract', accepted: true });
      }
      signed.finalizeAllInputs();
      assert.equal(signed.getFee(), 10000n);
      const tx = signed.extractTransaction();
      const imported = sdk.Psbt.fromBase64(signed.toBase64(), { network });
      assert.throws(() => imported.extractTransaction(), /validat/i);
      validate(imported);
      const roundtrip = imported.extractTransaction();
      assert.equal(roundtrip.toHex(), tx.toHex());
      const acceptance = await allowed(tx.toHex());
      records.cases.push({ form: f.kind, sighash: flag, txid: tx.getId(), accepted: acceptance.allowed, fee: signed.getFee().toString() });
      records.independent.push({ form: f.kind, sighash: flag, funding: f.raw, unsigned: unsignedHex,
        scriptCode: hex(scriptCode), amount: f.output.value.toString(), digest: hex(digest),
        core: independent.hex, sdk: tx.toHex() });
      await rejected(mutateSignature(tx, sig => { sig[sig.length - 1] &= ~0x40; return sig; }), `${f.kind}/${flag}: missing ForkID`);
      if (flag === 0x41) {
        const changed = sdk.Transaction.fromHex(tx.toHex()); changed.outs[0].value -= 1n;
        await rejected(changed.toHex(), `${f.kind}: changed ALL output`);
        await rejected(mutateSignature(tx, sig => { sig[sig.length - 3] ^= 1; return sig; }), `${f.kind}: changed signature`);
        const wrongAmountHash = unsignedTx.hashForGoldSignature(0, scriptCode, f.output.value + 1n, flag);
        const wrongAmountSig = sdk.script.signature.encode(ecc.sign(wrongAmountHash, keys[0].privateKey), flag);
        await rejected(mutateSignature(tx, () => wrongAmountSig), `${f.kind}: wrong prevout amount`);
        const wrongForkHash = unsignedTx.hashForWitnessV0(0, scriptCode, f.output.value, flag);
        assert.notEqual(hex(wrongForkHash), hex(digest));
        const wrongForkSig = sdk.script.signature.encode(ecc.sign(wrongForkHash, keys[0].privateKey), flag);
        await rejected(mutateSignature(tx, () => wrongForkSig), `${f.kind}: wrong full ForkID with protected suffix`);
        broadcast = tx;
      }
    }
    assert.equal(await rpc('sendrawtransaction', broadcast.toHex()), broadcast.getId());
    const blockhash = (await rpc('generatetoaddress', 1, miner.address))[0];
    assert.ok((await rpc('getrawtransaction', broadcast.getId(), true, blockhash)).confirmations >= 1);
    records.cases.push({ form: f.kind, confirmed: broadcast.getId(), blockhash });
    saveEvidence();
    console.log(`Core accepted six protected modes and confirmed ${f.kind}`);
  }
  const mixedSigned = sign(makePsbt(mixed, 0x41), mixed, 0x41);
  mixedSigned.finalizeAllInputs();
  const mixedTx = mixedSigned.extractTransaction();
  await allowed(mixedTx.toHex());
  await rpc('sendrawtransaction', mixedTx.toHex());
  const mixedBlock = (await rpc('generatetoaddress', 1, miner.address))[0];
  assert.ok((await rpc('getrawtransaction', mixedTx.getId(), true, mixedBlock)).confirmations >= 1);
  records.cases.push({ form: 'mixed-p2pkh-p2wpkh', confirmed: mixedTx.getId(), blockhash: mixedBlock });
  // Input1 has no corresponding output: Core's ForkID BIP143 branch hashes zero outputs.
  for (const flag of [0x43, 0xc3]) {
    const edgeSigned = sign(makePsbt(edge, flag), edge, flag);
    edgeSigned.finalizeAllInputs();
    const raw = edgeSigned.extractTransaction().toHex();
    await allowed(raw);
    records.cases.push({ form: 'single-out-of-range', sighash: flag, accepted: true, raw });
  }
  records.tip = await rpc('getblockchaininfo');
  records.finished = new Date().toISOString();
  records.status = 'passed';
  saveEvidence();
  console.log(`Evidence: ${evidencePath}`);
}
run().catch(error => {
  records.status = 'failed'; records.error = error.stack; saveEvidence();
  console.error(error); process.exitCode = 1;
});
