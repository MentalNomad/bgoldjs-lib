import * as assert from 'assert';
import * as ecc from 'tiny-secp256k1';
import ECPairFactory from 'ecpair';
import { describe, it } from 'mocha';
import {
  networks,
  payments,
  Psbt,
  script as bscript,
  Transaction,
} from 'bitcoinjs-lib';

const ECPair = ECPairFactory(ecc);
const keyPair = ECPair.fromPrivateKey(
  Uint8Array.from({ length: 32 }, (_, i) => (i === 31 ? 1 : 0)),
  { network: networks.bitcoingold },
);
const secondKeyPair = ECPair.fromPrivateKey(
  Uint8Array.from({ length: 32 }, (_, i) => (i === 31 ? 2 : 0)),
  { network: networks.bitcoingold },
);
const validator = (
  pubkey: Uint8Array,
  hash: Uint8Array,
  signature: Uint8Array,
): boolean => ECPair.fromPublicKey(pubkey).verify(hash, signature);
const LOCKTIME = 500_000_100;

function makeFundingTransaction(script: Uint8Array): Transaction {
  const tx = new Transaction();
  tx.addInput(new Uint8Array(32), 0xffffffff);
  tx.addOutput(script, 100_000n);
  return tx;
}

describe('Bitcoin Gold CLTV multisig payments and PSBT', () => {
  const multisig = payments.p2cltvms({
    locktime: LOCKTIME,
    m: 2,
    pubkeys: [keyPair.publicKey, secondKeyPair.publicKey],
    network: networks.bitcoingold,
  });

  it('generates and parses a canonical CLTV prefix, including zero and UInt32 edges', () => {
    const zero = payments.p2cltvms({
      locktime: 0,
      m: 2,
      pubkeys: [keyPair.publicKey, secondKeyPair.publicKey],
    });
    assert.strictEqual(zero.locktime, 0);
    assert.deepStrictEqual(bscript.decompile(zero.output!)!.slice(0, 3), [
      bscript.OPS.OP_0,
      bscript.OPS.OP_CHECKLOCKTIMEVERIFY,
      bscript.OPS.OP_DROP,
    ]);
    assert.strictEqual(payments.p2cltvms({ output: zero.output! }).locktime, 0);

    const parsed = payments.p2cltvms({ output: multisig.output! });
    assert.strictEqual(parsed.locktime, LOCKTIME);
    assert.strictEqual(parsed.m, 2);
    assert.deepStrictEqual(parsed.pubkeys, multisig.pubkeys);
    assert.throws(
      () => payments.p2cltvms({ output: multisig.output!, locktime: 0 }),
      /locktime mismatch/,
    );
    const max = payments.p2cltvms({
      locktime: 0xffffffff,
      m: 2,
      pubkeys: [keyPair.publicKey, secondKeyPair.publicKey],
    });
    assert.strictEqual(
      payments.p2cltvms({ output: max.output! }).locktime,
      0xffffffff,
    );
  });

  it('rejects non-canonical, negative, overflowing, and malformed CLTV prefixes', () => {
    const inner = bscript.decompile(multisig.output!)!.slice(3);
    const innerBytes = bscript.compile(inner);
    const nonMinimalPush = new Uint8Array(innerBytes.length + 4);
    nonMinimalPush.set([
      0x01,
      1,
      bscript.OPS.OP_CHECKLOCKTIMEVERIFY,
      bscript.OPS.OP_DROP,
    ]);
    nonMinimalPush.set(innerBytes, 4);
    assert.throws(
      () => payments.p2cltvms({ output: nonMinimalPush }),
      /canonical/,
    );

    const nonMinimalNumber = bscript.compile([
      Uint8Array.of(0x11, 0x00),
      bscript.OPS.OP_CHECKLOCKTIMEVERIFY,
      bscript.OPS.OP_DROP,
      ...inner,
    ]);
    assert.throws(
      () => payments.p2cltvms({ output: nonMinimalNumber }),
      /Non-minimally/,
    );

    const negative = bscript.compile([
      Uint8Array.of(0x81),
      bscript.OPS.OP_CHECKLOCKTIMEVERIFY,
      bscript.OPS.OP_DROP,
      ...inner,
    ]);
    assert.throws(() => payments.p2cltvms({ output: negative }), /locktime/);

    const oversized = bscript.compile([
      Uint8Array.of(0xff, 0xff, 0xff, 0xff, 0x01),
      bscript.OPS.OP_CHECKLOCKTIMEVERIFY,
      bscript.OPS.OP_DROP,
      ...inner,
    ]);
    assert.throws(
      () => payments.p2cltvms({ output: oversized }),
      /unsigned 32-bit/,
    );

    const wrongOpcode = Uint8Array.from(multisig.output!);
    wrongOpcode[5] = bscript.OPS.OP_DROP;
    assert.throws(
      () => payments.p2cltvms({ output: wrongOpcode }),
      /not p2cltvms/,
    );
    assert.throws(
      () =>
        payments.p2cltvms({ locktime: -1, m: 2, pubkeys: multisig.pubkeys }),
      /unsigned 32-bit/,
    );
    assert.throws(
      () =>
        payments.p2cltvms({
          locktime: 0x1_0000_0000,
          m: 2,
          pubkeys: multisig.pubkeys,
        }),
      /unsigned 32-bit/,
    );
  });

  it('checks integer multisig thresholds and consensus key counts before creating addresses', () => {
    for (const factory of [payments.p2ms, payments.p2cltvms]) {
      for (const m of [0, -1, 1.5, 21, NaN, Infinity]) {
        assert.throws(() =>
          factory({ locktime: 1, m, pubkeys: multisig.pubkeys }),
        );
      }
      for (const n of [0, -1, 1.5, 21]) {
        assert.throws(() =>
          factory({ locktime: 1, m: 1, n, pubkeys: multisig.pubkeys }),
        );
      }
      assert.throws(() =>
        factory({
          locktime: 1,
          m: 1,
          pubkeys: Array(21).fill(keyPair.publicKey),
        }),
      );
      const max = factory({
        locktime: 1,
        m: 20,
        n: 20,
        pubkeys: Array(20).fill(keyPair.publicKey),
      });
      const parsed = factory({ output: max.output! });
      assert.strictEqual(parsed.m, 20);
      assert.strictEqual(parsed.n, 20);
      assert.ok(payments.p2wsh({ redeem: max }).address);
    }
  });

  for (const wrap of ['p2sh', 'p2wsh', 'p2sh-p2wsh'] as const) {
    for (const sighashType of [0x41, 0x42, 0x43, 0xc1, 0xc2, 0xc3]) {
      it(`signs, finalizes, imports and revalidates ${wrap} CLTV multisig with ${sighashType.toString(16)}`, () => {
        const witness =
          wrap === 'p2sh'
            ? undefined
            : payments.p2wsh({
                redeem: multisig,
                network: networks.bitcoingold,
              });
        const outer =
          wrap === 'p2sh'
            ? payments.p2sh({ redeem: multisig, network: networks.bitcoingold })
            : wrap === 'p2sh-p2wsh'
              ? payments.p2sh({
                  redeem: witness!,
                  network: networks.bitcoingold,
                })
              : witness!;
        const funding = makeFundingTransaction(outer.output!);
        const psbt = new Psbt({
          network: networks.bitcoingold,
        });
        psbt.setLocktime(LOCKTIME);
        psbt.addInput({
          hash: funding.getHash(),
          index: 0,
          sequence: 0xfffffffe,
          sighashType,
          ...(wrap === 'p2sh'
            ? {
                nonWitnessUtxo: funding.toBuffer(),
                redeemScript: multisig.output!,
              }
            : {
                witnessUtxo: { script: outer.output!, value: 100_000n },
                ...(wrap === 'p2sh-p2wsh'
                  ? { redeemScript: witness!.output! }
                  : {}),
                witnessScript: multisig.output!,
              }),
        });
        psbt.addOutput({ script: outer.output!, value: 90_000n });
        assert.strictEqual(
          psbt.getInputType(0),
          `${wrap === 'p2sh' ? 'p2sh-' : wrap === 'p2sh-p2wsh' ? 'p2sh-p2wsh-' : 'p2wsh-'}cltvmultisig`,
        );
        psbt
          .signInput(0, keyPair, [sighashType])
          .signInput(0, secondKeyPair, [sighashType]);
        assert.strictEqual(psbt.validateSignaturesOfInput(0, validator), true);
        psbt.finalizeInput(0);
        const imported = Psbt.fromBase64(psbt.toBase64(), {
          network: networks.bitcoingold,
        });
        assert.strictEqual(
          imported.validateSignaturesOfInput(0, validator),
          true,
        );
        const tx = imported.extractTransaction();
        assert.ok(
          wrap === 'p2sh'
            ? tx.ins[0].script.length > 0
            : tx.ins[0].witness.length === 4,
        );
      });
    }
  }

  it('rejects finalized spends with wrong locktime type/value or a final sequence', () => {
    const outer = payments.p2wsh({
      redeem: multisig,
      network: networks.bitcoingold,
    });
    const funding = makeFundingTransaction(outer.output!);
    const createFinalized = (): Psbt => {
      const psbt = new Psbt({
        network: networks.bitcoingold,
      });
      psbt.setLocktime(LOCKTIME);
      psbt.addInput({
        hash: funding.getHash(),
        index: 0,
        sequence: 0xfffffffe,
        witnessUtxo: { script: outer.output!, value: 100_000n },
        witnessScript: multisig.output!,
      });
      psbt.addOutput({ script: outer.output!, value: 90_000n });
      psbt.signInput(0, keyPair).signInput(0, secondKeyPair).finalizeInput(0);
      return psbt;
    };

    const lower = createFinalized();
    lower.setLocktime(LOCKTIME - 1);
    assert.throws(
      () => lower.validateSignaturesOfInput(0, validator),
      /below CLTV/,
    );

    const wrongType = createFinalized();
    wrongType.setLocktime(LOCKTIME - 500_000_100);
    assert.throws(
      () => wrongType.validateSignaturesOfInput(0, validator),
      /mismatched CLTV locktime type/,
    );

    const finalSequence = createFinalized();
    finalSequence.setInputSequence(0, 0xffffffff);
    assert.throws(
      () => finalSequence.validateSignaturesOfInput(0, validator),
      /final sequence/,
    );
  });
});
