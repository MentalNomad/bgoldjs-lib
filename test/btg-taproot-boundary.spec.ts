import * as assert from 'assert';
import { describe, it } from 'mocha';
import { initEccLib, networks, payments, Psbt } from 'bitcoinjs-lib';
import * as ecc from 'tiny-secp256k1';
import { isP2TR } from 'bitcoinjs-lib/src/psbt/psbtutils';

// A valid BIP341 output using the secp256k1 generator's x coordinate.
const output = Uint8Array.from(
  Buffer.from(
    '512079be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798',
    'hex',
  ),
);

describe('BTG Taproot boundary', () => {
  it('recognizes encoded Taproot independently of payment network policy', () => {
    initEccLib(ecc);
    assert.strictEqual(isP2TR(output), true);
    assert.strictEqual(isP2TR(output.subarray(1)), false);
    assert.throws(() => payments.p2tr({ output }), /not supported/);
    assert.deepStrictEqual(
      payments.p2tr({ output, network: networks.bitcoin }).output,
      output,
    );
  });

  for (const network of [
    networks.bitcoingold,
    networks.bitcoingoldtestnet,
    networks.bitcoingoldregtest,
  ]) {
    it(`rejects Taproot outputs for ${network.bech32}`, () => {
      assert.throws(
        () => new Psbt({ network }).addOutput({ script: output, value: 1n }),
        /Taproot outputs are not supported/,
      );
    });
  }

  it('rejects an imported finalized Taproot spend before validation or extraction', () => {
    const bitcoin = new Psbt({ network: networks.bitcoin })
      .addInput({
        hash: new Uint8Array(32).fill(1),
        index: 0,
        witnessUtxo: { script: output, value: 100_000n },
      })
      .addOutput({ script: Uint8Array.of(0x51), value: 90_000n })
      .updateInput(0, {
        finalScriptWitness: Uint8Array.from([1, 64, ...new Uint8Array(64)]),
      });
    const imported = Psbt.fromBuffer(bitcoin.toBuffer());
    assert.throws(
      () => imported.validateSignaturesOfAllInputs(() => true),
      /Taproot.*not supported/,
    );
    assert.throws(() => imported.extractTransaction(), /must be validated/);
  });

  it('rejects imported Taproot outputs while retaining explicit Bitcoin parsing', () => {
    const bitcoin = new Psbt({ network: networks.bitcoin })
      .addInput({ hash: new Uint8Array(32).fill(1), index: 0 })
      .addOutput({ script: output, value: 1n });
    const raw = bitcoin.toBuffer();
    assert.doesNotThrow(() =>
      Psbt.fromBuffer(raw, { network: networks.bitcoin }),
    );
    for (const network of [
      networks.bitcoingold,
      networks.bitcoingoldtestnet,
      networks.bitcoingoldregtest,
    ]) {
      assert.throws(
        () => Psbt.fromBuffer(raw, { network }),
        /Taproot outputs are not supported/,
      );
    }
  });
});
