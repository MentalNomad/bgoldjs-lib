import * as assert from 'assert';
import * as ecc from 'tiny-secp256k1';
import ECPairFactory from 'ecpair';
import { describe, it } from 'mocha';

import {
  Block,
  networks,
  payments,
  Psbt,
  script as bscript,
  Transaction,
} from 'bitcoinjs-lib';
import { witnessStackToScriptWitness } from 'bitcoinjs-lib/src/psbt/psbtutils';

const ECPair = ECPairFactory(ecc);
const privateKey = Uint8Array.from({ length: 32 }, (_, i) =>
  i === 31 ? 1 : 0,
);
const keyPair = ECPair.fromPrivateKey(privateKey, {
  network: networks.bitcoingold,
});
const secondPrivateKey = Uint8Array.from({ length: 32 }, (_, i) =>
  i === 31 ? 2 : 0,
);
const secondKeyPair = ECPair.fromPrivateKey(secondPrivateKey, {
  network: networks.bitcoingold,
});
const validator = (
  pubkey: Uint8Array,
  hash: Uint8Array,
  signature: Uint8Array,
): boolean => ECPair.fromPublicKey(pubkey).verify(hash, signature);
const BTG_SIGHASH_TYPES = [0x41, 0x42, 0x43, 0xc1, 0xc2, 0xc3];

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

  it('exposes Core-derived BTG chain and proof-of-work parameters', () => {
    assert.strictEqual(networks.bitcoingold.forkHeight, 491407);
    assert.strictEqual(networks.bitcoingold.equihashForkHeight, 536200);
    assert.strictEqual(networks.bitcoingold.powLimit?.length, 66);
    assert.strictEqual(networks.bitcoingold.powLimitLegacy?.length, 66);
    assert.deepStrictEqual(networks.bitcoingold.equihash, {
      n: 144,
      k: 5,
      person: 'BgoldPoW',
    });
    assert.strictEqual(networks.bitcoingoldtestnet.forkHeight, 1);
    assert.strictEqual(networks.bitcoingoldtestnet.equihashForkHeight, 14300);
    assert.strictEqual(networks.bitcoingoldtestnet.lwma.enableHeight, 81);
    assert.strictEqual(
      networks.bitcoingoldtestnet.lwmaLegacy?.adjustWeight,
      13632,
    );
    assert.strictEqual(
      networks.bitcoingoldtestnet.lwmaLegacy?.minDenominator,
      3,
    );
    assert.strictEqual(networks.bitcoingoldregtest.forkHeight, 2000);
    assert.deepStrictEqual(networks.bitcoingoldregtest.equihashLegacy, {
      n: 48,
      k: 5,
      person: 'ZcashPoW',
    });
  });

  it('builds the BIP143 preimage with the full 0x4f00 fork-id word', () => {
    const tx = new Transaction();
    tx.addInput(new Uint8Array(32).fill(1), 2);
    tx.addInput(new Uint8Array(32).fill(2), 3);
    tx.addOutput(Uint8Array.of(0x51), 12_345n);
    const script = Uint8Array.of(0x51);

    for (const hashType of BTG_SIGHASH_TYPES) {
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

  it('rejects non-canonical CompactSize integers in strict and prefix transaction parsing', () => {
    const tx = new Transaction();
    tx.addInput(new Uint8Array(32).fill(1), 0);
    tx.addOutput(Uint8Array.of(0x51), 10n);
    const encoded = tx.toBuffer();
    const nonCanonical = new Uint8Array(encoded.length + 2);
    nonCanonical.set(encoded.subarray(0, 4), 0);
    nonCanonical.set([0xfd, 0x01, 0x00], 4);
    nonCanonical.set(encoded.subarray(5), 7);

    assert.throws(
      () => Transaction.fromBuffer(nonCanonical),
      /Non-canonical CompactSize integer/,
    );
    assert.throws(
      () => Transaction.fromBuffer(nonCanonical, true),
      /Non-canonical CompactSize integer/,
    );

    const block = new Uint8Array(81 + nonCanonical.length);
    block[80] = 1;
    block.set(nonCanonical, 81);
    assert.throws(
      () => Block.fromBuffer(block),
      /Non-canonical CompactSize integer/,
    );
  });

  it('rejects truncated CompactSize integers', () => {
    assert.throws(
      () => Transaction.fromBuffer(Uint8Array.of(0, 0, 0, 0, 0xfd, 1)),
      /buffer too small/,
    );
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

  for (const type of ['p2pkh', 'p2wpkh'] as const) {
    for (const hashType of BTG_SIGHASH_TYPES) {
      it(`signs and revalidates ${type.toUpperCase()} with sighash 0x${hashType.toString(16)}`, () => {
        const payment = payments[type]({
          pubkey: keyPair.publicKey,
          network: networks.bitcoingold,
        });
        const funding = makeFundingTransaction(payment.output!);
        const psbt = new Psbt({ network: networks.bitcoingold });
        psbt.addInput({
          hash: funding.getHash(),
          index: 0,
          sighashType: hashType,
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
        psbt.signInput(0, keyPair, [hashType]);
        assert.strictEqual(psbt.validateSignaturesOfInput(0, validator), true);
        psbt.finalizeInput(0);
        const imported = Psbt.fromBase64(psbt.toBase64(), {
          network: networks.bitcoingold,
        });
        assert.strictEqual(
          imported.validateSignaturesOfInput(0, validator),
          true,
        );
        assert.doesNotThrow(() => imported.extractTransaction());
      });
    }
  }

  it('reconstructs a finalized nested P2WPKH redeem script before validation', () => {
    const witnessPayment = payments.p2wpkh({
      pubkey: keyPair.publicKey,
      network: networks.bitcoingold,
    });
    const nestedPayment = payments.p2sh({
      redeem: witnessPayment,
      network: networks.bitcoingold,
    });
    const funding = makeFundingTransaction(nestedPayment.output!);
    const psbt = new Psbt({ network: networks.bitcoingold });
    psbt.addInput({
      hash: funding.getHash(),
      index: 0,
      witnessUtxo: { script: nestedPayment.output!, value: 100_000n },
      redeemScript: witnessPayment.output!,
    });
    psbt.addOutput({ script: nestedPayment.output!, value: 90_000n });
    psbt.signInput(0, keyPair);
    assert.strictEqual(psbt.validateSignaturesOfInput(0, validator), true);
    psbt.finalizeInput(0);

    const imported = Psbt.fromBase64(psbt.toBase64(), {
      network: networks.bitcoingold,
    });
    assert.throws(() => imported.extractTransaction());
    assert.strictEqual(imported.validateSignaturesOfInput(0, validator), true);
    assert.strictEqual(imported.extractTransaction().ins[0].witness.length, 2);
  });

  it('rejects non-canonical, truncated, and trailing finalized witness data', () => {
    const payment = payments.p2wpkh({
      pubkey: keyPair.publicKey,
      network: networks.bitcoingold,
    });
    const funding = makeFundingTransaction(payment.output!);
    const psbt = new Psbt({ network: networks.bitcoingold });
    psbt.addInput({
      hash: funding.getHash(),
      index: 0,
      witnessUtxo: { script: payment.output!, value: 100_000n },
    });
    psbt.addOutput({ script: payment.output!, value: 90_000n });
    psbt.signInput(0, keyPair);
    psbt.finalizeInput(0);
    const input = psbt.data.inputs[0];
    const validWitness = input.finalScriptWitness!;

    input.finalScriptWitness = new Uint8Array(validWitness.length + 1);
    input.finalScriptWitness.set(validWitness);
    input.finalScriptWitness[validWitness.length] = 0x99;
    assert.throws(
      () => psbt.validateSignaturesOfInput(0, validator),
      /malformed final witness/,
    );

    input.finalScriptWitness = new Uint8Array(validWitness.length + 2);
    input.finalScriptWitness.set([0xfd, 0x02, 0x00]);
    input.finalScriptWitness.set(validWitness.subarray(1), 3);
    assert.throws(
      () => psbt.validateSignaturesOfInput(0, validator),
      /malformed final witness/,
    );

    input.finalScriptWitness = Uint8Array.from(validWitness);
    const signatureLength = input.finalScriptWitness[1];
    const publicKeyLengthOffset = 2 + signatureLength;
    assert.strictEqual(input.finalScriptWitness[publicKeyLengthOffset], 33);
    input.finalScriptWitness[publicKeyLengthOffset] = 34;
    assert.throws(
      () => psbt.validateSignaturesOfInput(0, validator),
      /malformed final witness/,
    );
  });

  for (const wrap of ['p2wsh', 'p2sh-p2wsh'] as const) {
    it(`revalidates imported finalized ${wrap.toUpperCase()} multisig`, () => {
      const multisig = payments.p2ms({
        m: 2,
        pubkeys: [keyPair.publicKey, secondKeyPair.publicKey],
      });
      const witness = payments.p2wsh({
        redeem: multisig,
        network: networks.bitcoingold,
      });
      const outer =
        wrap === 'p2sh-p2wsh'
          ? payments.p2sh({ redeem: witness, network: networks.bitcoingold })
          : witness;
      const funding = makeFundingTransaction(outer.output!);
      const psbt = new Psbt({ network: networks.bitcoingold });
      psbt.addInput({
        hash: funding.getHash(),
        index: 0,
        witnessUtxo: { script: outer.output!, value: 100_000n },
        ...(wrap === 'p2sh-p2wsh' ? { redeemScript: witness.output! } : {}),
        witnessScript: multisig.output!,
      });
      psbt.addOutput({ script: outer.output!, value: 90_000n });
      psbt.signInput(0, keyPair).signInput(0, secondKeyPair);
      assert.strictEqual(psbt.validateSignaturesOfInput(0, validator), true);
      psbt.finalizeInput(0);

      const imported = Psbt.fromBase64(psbt.toBase64(), {
        network: networks.bitcoingold,
      });
      assert.strictEqual(
        imported.validateSignaturesOfInput(0, validator),
        true,
      );
      assert.strictEqual(
        imported.extractTransaction().ins[0].witness.length,
        4,
      );
    });
  }

  it('revalidates imported finalized legacy P2SH multisig', () => {
    const multisig = payments.p2ms({
      m: 2,
      pubkeys: [keyPair.publicKey, secondKeyPair.publicKey],
    });
    const outer = payments.p2sh({
      redeem: multisig,
      network: networks.bitcoingold,
    });
    const funding = makeFundingTransaction(outer.output!);
    const psbt = new Psbt({ network: networks.bitcoingold });
    psbt.addInput({
      hash: funding.getHash(),
      index: 0,
      nonWitnessUtxo: funding.toBuffer(),
      redeemScript: multisig.output!,
    });
    psbt.addOutput({ script: outer.output!, value: 90_000n });
    psbt.signInput(0, keyPair).signInput(0, secondKeyPair);
    assert.strictEqual(psbt.validateSignaturesOfInput(0, validator), true);
    psbt.finalizeInput(0);

    const imported = Psbt.fromBase64(psbt.toBase64(), {
      network: networks.bitcoingold,
    });
    assert.strictEqual(imported.validateSignaturesOfInput(0, validator), true);
    assert.strictEqual(
      imported.extractTransaction().ins[0].script.length > 0,
      true,
    );
  });

  for (const mutation of ['setter', 'in-place'] as const) {
    it(`reauthenticates serialized non-witness UTXO bytes after ${mutation} mutation`, () => {
      const payment = payments.p2pkh({
        pubkey: keyPair.publicKey,
        network: networks.bitcoingold,
      });
      const funding = makeFundingTransaction(payment.output!);
      const replacement = makeFundingTransaction(payment.output!, 99_000n);
      const psbt = new Psbt({ network: networks.bitcoingold });
      psbt.addInput({
        hash: funding.getHash(),
        index: 0,
        nonWitnessUtxo: funding.toBuffer(),
      });
      psbt.addOutput({ script: payment.output!, value: 90_000n });
      psbt.signInput(0, keyPair);
      assert.strictEqual(psbt.validateSignaturesOfInput(0, validator), true);
      psbt.finalizeInput(0);

      if (mutation === 'setter') {
        psbt.data.inputs[0].nonWitnessUtxo = replacement.toBuffer();
      } else {
        psbt.data.inputs[0].nonWitnessUtxo!.set(replacement.toBuffer());
      }
      assert.throws(
        () => psbt.validateSignaturesOfInput(0, validator),
        /Non-witness UTXO hash.*doesn't match/,
      );
      assert.throws(
        () => psbt.extractTransaction(),
        /Non-witness UTXO hash.*doesn't match/,
      );
    });
  }

  for (const wrap of ['p2wsh', 'p2sh-p2wsh', 'p2sh'] as const) {
    it(`rejects extra finalized signatures for ${wrap.toUpperCase()} multisig`, () => {
      const multisig = payments.p2ms({
        m: 1,
        pubkeys: [keyPair.publicKey, secondKeyPair.publicKey],
      });
      const witness = payments.p2wsh({
        redeem: multisig,
        network: networks.bitcoingold,
      });
      const outer =
        wrap === 'p2sh'
          ? payments.p2sh({ redeem: multisig, network: networks.bitcoingold })
          : wrap === 'p2sh-p2wsh'
            ? payments.p2sh({ redeem: witness, network: networks.bitcoingold })
            : witness;
      const funding = makeFundingTransaction(outer.output!);
      const psbt = new Psbt({ network: networks.bitcoingold });
      psbt.addInput({
        hash: funding.getHash(),
        index: 0,
        ...(wrap === 'p2sh'
          ? {
              nonWitnessUtxo: funding.toBuffer(),
              redeemScript: multisig.output!,
            }
          : {
              witnessUtxo: { script: outer.output!, value: 100_000n },
              ...(wrap === 'p2sh-p2wsh'
                ? { redeemScript: witness.output! }
                : {}),
              witnessScript: multisig.output!,
            }),
      });
      psbt.addOutput({ script: outer.output!, value: 90_000n });
      psbt.signInput(0, keyPair).signInput(0, secondKeyPair);
      const signatures = psbt.data.inputs[0].partialSig!.map(
        partialSig => partialSig.signature,
      );
      const input = psbt.data.inputs[0];
      delete input.partialSig;
      delete input.redeemScript;
      delete input.witnessScript;
      if (wrap === 'p2sh') {
        input.finalScriptSig = bscript.compile([
          0,
          ...signatures,
          multisig.output!,
        ]);
      } else {
        if (wrap === 'p2sh-p2wsh') {
          input.finalScriptSig = bscript.compile([witness.output!]);
        }
        input.finalScriptWitness = witnessStackToScriptWitness([
          new Uint8Array(0),
          ...signatures,
          multisig.output!,
        ]);
      }

      const imported = Psbt.fromBase64(psbt.toBase64(), {
        network: networks.bitcoingold,
      });
      assert.throws(
        () => imported.validateSignaturesOfInput(0, validator),
        /invalid multisig stack/,
      );
    });
  }
});
