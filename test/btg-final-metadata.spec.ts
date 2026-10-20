import * as assert from 'assert';
import { describe, it } from 'mocha';
import { networks, payments, Psbt, script, Transaction } from 'bitcoinjs-lib';
import { witnessStackToScriptWitness } from 'bitcoinjs-lib/src/psbt/psbtutils';
import * as ecc from 'tiny-secp256k1';
import ECPairFactory from 'ecpair';

const network = networks.bitcoingoldregtest;
const key = ECPairFactory(ecc).fromPrivateKey(new Uint8Array(32).fill(0x11), {
  network,
});
const validator = (
  pubkey: Uint8Array,
  hash: Uint8Array,
  signature: Uint8Array,
) => ecc.verify(hash, pubkey, signature);

describe('Authenticated BTG final stack placement', () => {
  for (const witness of [false, true]) {
    it(`rejects conflicting script metadata for ${witness ? 'P2WPKH' : 'P2PKH'}`, () => {
      const payment = (witness ? payments.p2wpkh : payments.p2pkh)({
        pubkey: key.publicKey,
        network,
      });
      const funding = new Transaction();
      funding.addInput(new Uint8Array(32), 0xffffffff);
      funding.addOutput(payment.output!, 100000n);
      const psbt = new Psbt({ network })
        .addInput({
          hash: funding.getId(),
          index: 0,
          nonWitnessUtxo: funding.toBuffer(),
          ...(witness ? { witnessUtxo: funding.outs[0] } : {}),
        })
        .addOutput({ script: payment.output!, value: 99000n });
      psbt.signInput(0, key);
      const signature = psbt.data.inputs[0].partialSig![0].signature;
      assert.ok(psbt.validateSignaturesOfAllInputs(validator));
      psbt.finalizeAllInputs();
      assert.doesNotThrow(() => psbt.extractTransaction());
      const input = psbt.data.inputs[0];
      if (witness) {
        input.redeemScript = payments.p2pkh({
          pubkey: key.publicKey,
          network,
        }).output;
        input.finalScriptSig = script.compile([signature, key.publicKey]);
        delete input.finalScriptWitness;
      } else {
        input.witnessScript = Uint8Array.of(0x51);
        input.finalScriptSig = new Uint8Array(0);
        input.finalScriptWitness = witnessStackToScriptWitness([
          signature,
          key.publicKey,
        ]);
      }
      assert.throws(
        () => psbt.validateSignaturesOfAllInputs(validator),
        /unrelated .*Script metadata/,
      );
      assert.throws(
        () => psbt.extractTransaction(),
        /unrelated .*Script metadata/,
      );
    });
  }
});
