import * as assert from 'assert';
import { describe, it } from 'mocha';
import { Psbt, Transaction, networks, payments } from 'bitcoinjs-lib';
import * as ecc from 'tiny-secp256k1';
import ECPairFactory from 'ecpair';

const network = networks.bitcoingoldregtest;
const key = ECPairFactory(ecc).fromPrivateKey(new Uint8Array(32).fill(0x11), {
  network,
});
const outputScript = payments.p2wpkh({
  pubkey: key.publicKey,
  network,
}).output!;
const limit = 21000000n * 100000000n;
const validator = (pubkey: Uint8Array, hash: Uint8Array, sig: Uint8Array) =>
  ecc.verify(hash, pubkey, sig);
function funded(value: bigint): Psbt {
  const funding = new Transaction();
  funding.addInput(new Uint8Array(32), 0xffffffff);
  funding.addOutput(outputScript, value);
  return new Psbt({ network }).addInput({
    hash: funding.getId(),
    index: 0,
    nonWitnessUtxo: funding.toBuffer(),
    witnessUtxo: funding.outs[0],
  });
}
describe('BTG monetary boundaries', () => {
  it('rejects imported negative and excessive unsigned outputs', () => {
    const psbt = funded(100000n).addOutput({
      script: outputScript,
      value: 90000n,
    });
    const raw = Buffer.from(psbt.toBuffer());
    const position = raw.indexOf(Buffer.from('905f010000000000', 'hex'));
    assert.ok(position > 0);
    for (const value of [-1n, limit + 1n]) {
      const changed = Buffer.from(raw);
      changed.writeBigInt64LE(value, position);
      assert.throws(
        () => Psbt.fromBuffer(changed, { network }),
        /monetary range/,
      );
    }
  });
  it('checks aggregate outputs before mutating construction state', () => {
    const psbt = new Psbt({ network }).addOutput({
      script: outputScript,
      value: limit,
    });
    assert.throws(
      () => psbt.addOutput({ script: outputScript, value: 1n }),
      /output total/,
    );
    assert.equal(psbt.txOutputs.length, 1);
  });
  it('rejects negative and excessive witness amounts before signing', () => {
    for (const value of [-1n, limit + 1n]) {
      const psbt = new Psbt({ network })
        .addInput({
          hash: new Uint8Array(32),
          index: 0,
          witnessUtxo: { script: outputScript, value },
        })
        .addOutput({ script: outputScript, value: 1n });
      assert.throws(() => psbt.signInput(0, key), /monetary range/);
    }
  });
  it('retains exact bigint fees at the maximum monetary boundary', () => {
    const psbt = funded(limit).addOutput({
      script: outputScript,
      value: limit - 10000n,
    });
    psbt.signInput(0, key);
    assert.ok(psbt.validateSignaturesOfAllInputs(validator));
    psbt.finalizeAllInputs();
    const tx = psbt.extractTransaction();
    assert.equal(tx.outs[0].value, limit - 10000n);
    assert.equal(psbt.getFee(), 10000n);
    assert.equal(psbt.getFeeRate(), Number(10000n / BigInt(tx.virtualSize())));
  });
  it('rejects aggregate input values exceeding the monetary supply', () => {
    const psbt = funded(limit)
      .addInput({
        hash: new Uint8Array(32).fill(2),
        index: 0,
        witnessUtxo: { script: outputScript, value: 1n },
      })
      .addOutput({ script: outputScript, value: limit });
    psbt.signAllInputs(key);
    assert.ok(psbt.validateSignaturesOfAllInputs(validator));
    psbt.finalizeAllInputs();
    assert.throws(() => psbt.getFee(), /input total/);
    assert.throws(() => psbt.extractTransaction(), /input total/);
  });
});
