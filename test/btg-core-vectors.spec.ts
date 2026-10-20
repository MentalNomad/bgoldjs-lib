import * as assert from 'assert';
import { describe, it } from 'mocha';
import { Transaction, script } from 'bitcoinjs-lib';
import * as ecc from 'tiny-secp256k1';
import { ECPairFactory } from 'ecpair';
import vectors from './fixtures/btg-core21-signatures.json';

const keys = [0x11, 0x22].map(byte =>
  ECPairFactory(ecc).fromPrivateKey(new Uint8Array(32).fill(byte)),
);

describe('Independently verified Core21 ForkID79 vectors', () => {
  for (const vector of vectors.cases) {
    it(`${vector.form}, protected suffix ${vector.sighash.toString(16)}`, () => {
      const tx = Transaction.fromHex(vector.unsigned);
      const digest = tx.hashForGoldSignature(
        0,
        Uint8Array.from(Buffer.from(vector.scriptCode, 'hex')),
        BigInt(vector.amount),
        vector.sighash,
      );
      assert.strictEqual(Buffer.from(digest).toString('hex'), vector.digest);
      const core = Transaction.fromHex(vector.core);
      const stack = core.ins[0].witness.length
        ? core.ins[0].witness
        : script.decompile(core.ins[0].script)!;
      const signatures = stack.filter(
        (item): item is Uint8Array =>
          item instanceof Uint8Array && item.length > 8 && item[0] === 0x30,
      );
      assert.strictEqual(
        signatures.length,
        vector.form.includes('multisig') ? 2 : 1,
      );
      signatures.forEach((sig, index) => {
        const decoded = script.signature.decode(sig);
        assert.strictEqual(decoded.hashType, vector.sighash);
        assert.ok(ecc.verify(digest, keys[index].publicKey, decoded.signature));
      });
      const wrongAmount = tx.hashForGoldSignature(
        0,
        Uint8Array.from(Buffer.from(vector.scriptCode, 'hex')),
        BigInt(vector.amount) + 1n,
        vector.sighash,
      );
      assert.notStrictEqual(
        Buffer.from(wrongAmount).toString('hex'),
        vector.digest,
      );
    });
  }
});
