// Public deterministic signing material only. No network calls or broadcasts.
import * as sdk from 'bgoldjs-lib';
import * as ecc from 'tiny-secp256k1';
import { ECPairFactory } from 'ecpair';
import { BIP32Factory } from 'bip32';

const check = (condition, message) => {
  if (!condition) throw new Error(message);
};
const network = sdk.networks.bitcoingoldregtest;
const ECPair = ECPairFactory(ecc);
const keys = [0x11, 0x22].map(byte =>
  ECPair.fromPrivateKey(new Uint8Array(32).fill(byte), { network }),
);
const random = ECPair.makeRandom({ network });
check(
  ECPair.fromWIF(random.toWIF(), network).publicKey.every(
    (byte, i) => byte === random.publicKey[i],
  ),
  'secure random/WIF roundtrip',
);
const witnessScript = sdk.payments.p2ms({
  m: 2,
  pubkeys: keys.map(k => k.publicKey),
  network,
}).output;
const payment = sdk.payments.p2wsh({
  redeem: { output: witnessScript, network },
  network,
});
const funding = new sdk.Transaction();
funding.addInput(new Uint8Array(32), 0xffffffff);
funding.setInputScript(0, Uint8Array.of(1, 1));
funding.addOutput(payment.output, 100000n);
const unsigned = new sdk.Psbt({ network })
  .addInput({
    hash: funding.getId(),
    index: 0,
    nonWitnessUtxo: funding.toBuffer(),
    witnessUtxo: funding.outs[0],
    witnessScript,
  })
  .addOutput({
    address: sdk.payments.p2wpkh({ pubkey: keys[0].publicKey, network })
      .address,
    value: 90000n,
  });
const partials = keys.map(key => {
  const psbt = sdk.Psbt.fromBase64(unsigned.toBase64(), { network });
  psbt.signInput(0, key);
  return psbt;
});
const signed = partials[0].combine(partials[1]);
const validator = (pubkey, digest, signature) =>
  ecc.verify(digest, pubkey, signature);
check(signed.validateSignaturesOfAllInputs(validator), 'multisig signatures');
signed.finalizeAllInputs();
const imported = sdk.Psbt.fromBase64(signed.toBase64(), { network });
check(
  imported.validateSignaturesOfAllInputs(validator),
  'imported final stack',
);
const tx = imported.extractTransaction();
check(imported.getFee() === 10000n, 'bigint fee');
const child = BIP32Factory(ecc)
  .fromSeed(
    Uint8Array.from({ length: 32 }, (_, i) => i),
    sdk.networks.bitcoingold,
  )
  .derivePath("m/84'/156'/0'/0/0");
const address = sdk.payments.p2wpkh({
  pubkey: child.publicKey,
  network: sdk.networks.bitcoingold,
}).address;
check(
  address === 'btg1qsszv2j8t997r5wg6m8n0myhsnr09zpat6xvvpt',
  'coin156 address',
);
export const result = {
  ok: true,
  txid: tx.getId(),
  feeSats: imported.getFee().toString(),
  address,
  secureRandomWifRoundtrip: true,
  bufferGlobalRequired: typeof globalThis.Buffer !== 'undefined',
};
globalThis.BGOLD_BROWSER_RESULT = result;
// Expose the library for this isolated smoke page's independent header checks.
globalThis.BGOLD_BROWSER_SDK = sdk;
console.log(result);
