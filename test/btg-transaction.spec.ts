import * as assert from 'assert';
import * as ecc from 'tiny-secp256k1';
import ECPairFactory from 'ecpair';
import { describe, it } from 'mocha';

import { networks, payments, Psbt, Transaction } from 'bitcoinjs-lib';

const ECPair = ECPairFactory(ecc);
const privateKey = Uint8Array.from({ length: 32 }, (_, i) =>
  i === 31 ? 1 : 0,
);
const keyPair = ECPair.fromPrivateKey(privateKey, {
  network: networks.bitcoingold,
});
const validator = (
  pubkey: Uint8Array,
  hash: Uint8Array,
  signature: Uint8Array,
): boolean => ECPair.fromPublicKey(pubkey).verify(hash, signature);

function makeFundingTransaction(
  script: Uint8Array,
  value = 100_000n,
): Transaction {
  const tx = new Transaction();
  tx.addInput(new Uint8Array(32), 0xffffffff);
  tx.addOutput(script, value);
  return tx;
}

describe('Bitcoin Gold ForkID transactions', () => {
  it('uses Bitcoin Gold as the default public network', () => {
    assert.strictEqual(networks.defaultNetwork, networks.bitcoingold);
    const payment = payments.p2pkh({ pubkey: keyPair.publicKey });
    const psbt = new Psbt().addOutput({
      address: payment.address!,
      value: 1n,
    });
    assert.deepStrictEqual(psbt.txOutputs[0].script, payment.output);
  });

  it('builds the BIP143 preimage with the full 0x4f00 fork-id word', () => {
    const tx = new Transaction();
    tx.addInput(new Uint8Array(32).fill(1), 2);
    tx.addInput(new Uint8Array(32).fill(2), 3);
    tx.addOutput(Uint8Array.of(0x51), 12_345n);
    const script = Uint8Array.of(0x51);

    for (const hashType of [0x41, 0x42, 0x43, 0xc1, 0xc2, 0xc3]) {
      assert.deepStrictEqual(
        tx.hashForGoldSignature(0, script, 5_000n, hashType),
        tx.hashForWitnessV0(0, script, 5_000n, 0x4f00 | hashType),
      );
    }
    assert.notDeepStrictEqual(
      tx.hashForGoldSignature(0, script, 5_000n, 0x41),
      tx.hashForSignature(0, script, 0x41),
    );
  });

  it('uses a zero hashOutputs for protected SINGLE beyond the output list', () => {
    const tx = new Transaction();
    tx.addInput(new Uint8Array(32).fill(1), 0);
    tx.addInput(new Uint8Array(32).fill(2), 1);
    tx.addOutput(Uint8Array.of(0x51), 10n);
    const script = Uint8Array.of(0x51);

    for (const hashType of [0x43, 0xc3]) {
      assert.deepStrictEqual(
        tx.hashForGoldSignature(1, script, 5_000n, hashType),
        tx.hashForWitnessV0(1, script, 5_000n, 0x4f00 | hashType),
      );
      assert.notDeepStrictEqual(
        tx.hashForGoldSignature(1, script, 5_000n, hashType),
        Uint8Array.from({ length: 32 }, (_, i) => (i === 31 ? 1 : 0)),
      );
    }
  });

  for (const type of ['p2pkh', 'p2wpkh'] as const) {
    it(`signs and extracts default-protected ${type.toUpperCase()} PSBTs`, () => {
      const payment = payments[type]({
        pubkey: keyPair.publicKey,
        network: networks.bitcoingold,
      });
      const funding = makeFundingTransaction(payment.output!);
      const psbt = new Psbt({ network: networks.bitcoingold });
      psbt.addInput({
        hash: funding.getHash(),
        index: 0,
        ...(type === 'p2pkh'
          ? { nonWitnessUtxo: funding.toBuffer() }
          : {
              witnessUtxo: {
                script: payment.output!,
                value: 100_000n,
              },
            }),
      });
      psbt.addOutput({ script: payment.output!, value: 90_000n });

      psbt.signInput(0, keyPair);
      assert.strictEqual(
        psbt.data.inputs[0].partialSig![0].signature[
          psbt.data.inputs[0].partialSig![0].signature.length - 1
        ],
        0x41,
      );
      assert.strictEqual(psbt.validateSignaturesOfInput(0, validator), true);
      psbt.finalizeInput(0);
      const extracted = psbt.extractTransaction();
      assert.strictEqual(
        extracted.ins[0].witness.length > 0,
        type === 'p2wpkh',
      );
      assert.strictEqual(extracted.ins[0].script.length > 0, type === 'p2pkh');

      const imported = Psbt.fromBase64(psbt.toBase64(), {
        network: networks.bitcoingold,
      });
      assert.throws(
        () => imported.extractTransaction(),
        /must be validated before extraction/,
      );
      assert.strictEqual(
        imported.validateSignaturesOfAllInputs(validator),
        true,
      );
      assert.strictEqual(
        imported.extractTransaction().toHex(),
        extracted.toHex(),
      );
    });
  }
});
