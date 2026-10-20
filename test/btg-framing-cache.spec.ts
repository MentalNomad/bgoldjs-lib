import * as assert from 'assert';
import { describe, it } from 'mocha';
import { Psbt, Transaction, payments, networks } from 'bitcoinjs-lib';
import { BufferReader } from 'bitcoinjs-lib/src/bufferutils';
import * as ecc from 'tiny-secp256k1';
import ECPairFactory from 'ecpair';

const network = networks.bitcoingoldregtest;
const key = ECPairFactory(ecc).fromPrivateKey(new Uint8Array(32).fill(0x11), {
  network,
});
const validator = (pubkey: Uint8Array, hash: Uint8Array, sig: Uint8Array) =>
  ecc.verify(hash, pubkey, sig);
function unsigned(): Psbt {
  const script = payments.p2wpkh({ pubkey: key.publicKey, network }).output!;
  const fund = new Transaction();
  fund.addInput(new Uint8Array(32), 0xffffffff);
  fund.addOutput(script, 100000n);
  return new Psbt({ network })
    .addInput({
      hash: fund.getId(),
      index: 0,
      nonWitnessUtxo: fund.toBuffer(),
      witnessUtxo: fund.outs[0],
    })
    .addOutput({ script, value: 90000n });
}
describe('Strict PSBT framing and isolated extraction', () => {
  it('round-trips zero-count input/output maps without phantom map separators', () => {
    const empty = new Psbt({ network });
    const inputOnly = new Psbt({ network }).addInput({
      hash: new Uint8Array(32).fill(1),
      index: 0,
    });
    const outputOnly = new Psbt({ network }).addOutput({
      script: Uint8Array.of(0x51),
      value: 1n,
    });
    for (const original of [empty, inputOnly, outputOnly]) {
      const raw = original.toBuffer();
      assert.deepEqual(Psbt.fromBuffer(raw, { network }).toBuffer(), raw);
      assert.equal(original.clone().toHex(), original.toHex());
      assert.throws(
        () =>
          Psbt.fromBuffer(Buffer.concat([raw, Buffer.from([0])]), { network }),
        /trailing PSBT/i,
      );
    }
  });
  it('rejects noncanonical map lengths and trailing or truncated data', () => {
    const raw = Buffer.from(unsigned().toBuffer());
    assert.equal(raw[5], 1);
    const nonminimal = Buffer.concat([
      raw.subarray(0, 5),
      Buffer.from([0xfd, 1, 0]),
      raw.subarray(6),
    ]);
    assert.throws(
      () => Psbt.fromBuffer(nonminimal, { network }),
      /canonical CompactSize/i,
    );
    assert.throws(
      () =>
        Psbt.fromBuffer(Buffer.concat([raw, Buffer.from([0x99])]), { network }),
      /trailing PSBT/i,
    );
    assert.throws(() =>
      Psbt.fromBuffer(raw.subarray(0, raw.length - 1), { network }),
    );
  });
  it('rejects witness serialization inside the BIP174 unsigned transaction', () => {
    const tx = new Transaction();
    tx.addInput(new Uint8Array(32).fill(1), 0);
    tx.addOutput(Uint8Array.of(0x51), 1n);
    tx.setWitness(0, [Uint8Array.of(1)]);
    const raw = tx.toBuffer();
    assert.ok(raw.length < 0xfd);
    const psbt = Buffer.concat([
      Buffer.from([0x70, 0x73, 0x62, 0x74, 0xff, 1, 0, raw.length]),
      raw,
      Buffer.from([0, 0, 0]),
    ]);
    assert.throws(() => Psbt.fromBuffer(psbt, { network }));
  });
  it('permits a valid permutation of global fields', () => {
    const psbt = unsigned();
    psbt.addUnknownKeyValToGlobal({
      key: Uint8Array.of(0x55),
      value: Uint8Array.of(1, 2, 3),
    });
    const raw = Buffer.from(psbt.toBuffer());
    const reader = new BufferReader(raw, 5);
    reader.readVarSlice();
    reader.readVarSlice();
    const firstEnd = reader.offset;
    reader.readVarSlice();
    reader.readVarSlice();
    const secondEnd = reader.offset;
    const reordered = Buffer.concat([
      raw.subarray(0, 5),
      raw.subarray(firstEnd, secondEnd),
      raw.subarray(5, firstEnd),
      raw.subarray(secondEnd),
    ]);
    assert.notDeepEqual(reordered, raw);
    assert.deepEqual(
      Psbt.fromBuffer(reordered, { network }).toBuffer(),
      psbt.toBuffer(),
    );
  });
  it('rejects a noncanonical script length inside witnessUtxo values', () => {
    const raw = Buffer.from(unsigned().toBuffer());
    const reader = new BufferReader(raw, 5);
    while (reader.readVarSlice().length !== 0) reader.readVarSlice();
    while (true) {
      const keyStart = reader.offset;
      const key = reader.readVarSlice();
      assert.ok(key.length > 0, 'witnessUtxo field exists');
      const value = reader.readVarSlice();
      if (key.length === 1 && key[0] === 1) {
        assert.strictEqual(value[8], 22);
        const nonminimal = Buffer.concat([
          raw.subarray(0, keyStart),
          Buffer.from([1, 1, value.length + 2]),
          value.subarray(0, 8),
          Buffer.from([0xfd, 22, 0]),
          value.subarray(9),
          raw.subarray(reader.offset),
        ]);
        assert.throws(
          () => Psbt.fromBuffer(nonminimal, { network }),
          /canonical CompactSize/i,
        );
        return;
      }
    }
  });
  it('rejects invalid hex characters and odd suffixes instead of truncating them', () => {
    const hex = unsigned().toHex();
    for (const suffix of ['0', 'zz'])
      assert.throws(
        () => Psbt.fromHex(hex + suffix, { network }),
        /Invalid PSBT hex/,
      );
    const txHex = new Transaction().toHex();
    for (const suffix of ['0', 'zz'])
      assert.throws(
        () => Transaction.fromHex(txHex + suffix),
        /Invalid transaction hex/,
      );
  });
  it('isolates returned transaction objects and their byte arrays from the PSBT', () => {
    const psbt = unsigned();
    psbt.signInput(0, key);
    assert.ok(psbt.validateSignaturesOfAllInputs(validator));
    psbt.finalizeAllInputs();
    const first = psbt.extractTransaction();
    const expected = first.toHex();
    first.outs[0].value = 1n;
    first.outs[0].script[0] ^= 1;
    first.ins[0].hash[0] ^= 1;
    first.ins[0].witness[0][0] ^= 1;
    assert.equal(psbt.extractTransaction().toHex(), expected);
    assert.equal(psbt.getFee(), 10000n);
  });
});
