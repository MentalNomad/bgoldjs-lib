// Public deterministic test keys and an invented funding transaction. Never fund these keys.
const assert = require('node:assert/strict');
const sdk = require('bgoldjs-lib');
const ecc = require('tiny-secp256k1');
const { ECPairFactory } = require('ecpair');
const ECPair = ECPairFactory(ecc);
const network = sdk.networks.bitcoingoldregtest;
const keys = [0x11, 0x22].map(byte => ECPair.fromPrivateKey(new Uint8Array(32).fill(byte), { network }));
const witnessScript = sdk.payments.p2ms({ m: 2, pubkeys: keys.map(k => k.publicKey), network }).output;
const payment = sdk.payments.p2wsh({ redeem: { output: witnessScript, network }, network });
const funding = new sdk.Transaction();
funding.addInput(new Uint8Array(32), 0xffffffff);
funding.setInputScript(0, Uint8Array.of(1, 1));
funding.addOutput(payment.output, 100000n);
const unsigned = new sdk.Psbt({ network })
  .addInput({ hash: funding.getId(), index: 0, nonWitnessUtxo: funding.toBuffer(),
    witnessUtxo: funding.outs[0], witnessScript })
  .addOutput({ address: sdk.payments.p2wpkh({ pubkey: keys[0].publicKey, network }).address, value: 90000n });

// Send the unsigned Base64 PSBT to each offline signer. Each has one key.
const first = sdk.Psbt.fromBase64(unsigned.toBase64(), { network });
first.signInput(0, keys[0]);
const second = sdk.Psbt.fromBase64(unsigned.toBase64(), { network });
second.signInput(0, keys[1]);
const combined = sdk.Psbt.fromBase64(first.toBase64(), { network }).combine(second);
assert.ok(combined.validateSignaturesOfAllInputs((pubkey, hash, signature) => ecc.verify(hash, pubkey, signature)));
for (const partial of combined.data.inputs[0].partialSig) assert.equal(partial.signature.at(-1), 0x41);
combined.finalizeAllInputs();
const reopened = sdk.Psbt.fromBase64(combined.toBase64(), { network });
assert.ok(reopened.validateSignaturesOfAllInputs((pubkey, hash, signature) => ecc.verify(hash, pubkey, signature)));
const transaction = reopened.extractTransaction();
assert.equal(reopened.getFee(), 10000n);
assert.equal(transaction.outs[0].value, 90000n);
console.log(JSON.stringify({ network: 'BTG regtest', multisigAddress: payment.address,
  signatures: 2, signatureSuffix: '41', feeSats: reopened.getFee().toString(),
  txid: transaction.getId(), raw: transaction.toHex() }, null, 2));
