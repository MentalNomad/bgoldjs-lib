'use strict';

const assert = require('node:assert/strict');
const sdk = require('bgoldjs-lib');
const bitgoUtxo = require('@bitgo/utxo-lib');
const {
  buildExchangeExample,
  findUniqueDepositOutput,
  prepareExchangeExample,
  signCheckedInput,
  verifyWithBitGo,
} = require('./example.cjs');

const REGTEST = sdk.networks.bitcoingoldregtest;
const BITGO_MAINNET = bitgoUtxo.networks.bitcoingold;
const SIGHASH_ALL_FORKID = 0x41;

function makeUnsignedWithChangedRecipient(prepared) {
  const { expectedIntent, fundingTx, fundingVout, prevout, deposit, unsigned } =
    prepared;
  return new sdk.Psbt({ network: REGTEST })
    .addInput({
      hash: fundingTx.getId(),
      index: fundingVout,
      sequence: expectedIntent.inputSequence,
      nonWitnessUtxo: fundingTx.toBuffer(),
      witnessUtxo: prevout,
      witnessScript: deposit.witnessScript,
      sighashType: SIGHASH_ALL_FORKID,
      bip32Derivation: unsigned.data.inputs[0].bip32Derivation,
    })
    .addOutput({
      script: expectedIntent.recipientScript,
      value: expectedIntent.recipientSats + 1n,
    })
    .addOutput({
      script: expectedIntent.changeScript,
      value: expectedIntent.changeSats,
    });
}

async function main() {
  const prepared = await prepareExchangeExample();
  const changedUnsigned = makeUnsignedWithChangedRecipient(prepared);
  assert.throws(
    () => signCheckedInput(changedUnsigned, prepared.expectedIntent, undefined),
    /recipient amount changed/,
  );
  assert.equal(
    changedUnsigned.data.inputs[0].partialSig?.length ?? 0,
    0,
    'a changed output must be refused before any signature is created',
  );

  const changedLocktime = prepared.unsigned.clone().setLocktime(500_000_000);
  assert.throws(
    () => signCheckedInput(changedLocktime, prepared.expectedIntent, undefined),
    /transaction locktime changed/,
  );
  assert.equal(
    changedLocktime.data.inputs[0].partialSig?.length ?? 0,
    0,
    'a changed locktime must be refused before signing',
  );

  const rbfSequence = 0xfffffffd;
  const changedRbf = prepared.unsigned.clone().setInputSequence(0, rbfSequence);
  assert.throws(
    () => signCheckedInput(changedRbf, prepared.expectedIntent, undefined),
    /input sequence changed/,
  );
  assert.equal(
    changedRbf.data.inputs[0].partialSig?.length ?? 0,
    0,
    'an RBF policy change must be refused before signing',
  );

  const changedVersion = prepared.unsigned.clone().setVersion(1);
  assert.throws(
    () => signCheckedInput(changedVersion, prepared.expectedIntent, undefined),
    /transaction version changed/,
  );

  const duplicateFunding = new sdk.Transaction();
  duplicateFunding.addInput(new Uint8Array(32), 0xffffffff);
  duplicateFunding.setInputScript(0, Uint8Array.of(1, 1));
  duplicateFunding.addOutput(
    prepared.expectedIntent.depositOutputScript,
    prepared.expectedIntent.fundingSats,
  );
  duplicateFunding.addOutput(
    prepared.expectedIntent.depositOutputScript,
    prepared.expectedIntent.fundingSats,
  );
  assert.throws(
    () =>
      findUniqueDepositOutput(
        duplicateFunding,
        prepared.expectedIntent.depositOutputScript,
      ),
    /exactly one output/,
  );

  const final = await buildExchangeExample();
  const bitgoTx = bitgoUtxo.bitgo.createTransactionFromBuffer(
    Buffer.from(final.rawWithdrawalHex, 'hex'),
    BITGO_MAINNET,
    { amountType: 'bigint' },
  );
  bitgoTx.outs[0].value += 1n;
  const alteredTxVerification = verifyWithBitGo(
    bitgoTx.toHex(),
    {
      script: prepared.expectedIntent.depositOutputScript,
      value: prepared.expectedIntent.fundingSats,
    },
    prepared.depositPubkeys,
  );
  assert.deepEqual(
    alteredTxVerification.signaturesByKey,
    [false, false, false],
    'BitGo must reject signatures after a recipient amount change',
  );

  const alteredPrevoutVerification = verifyWithBitGo(
    final.rawWithdrawalHex,
    {
      script: prepared.expectedIntent.depositOutputScript,
      value: prepared.expectedIntent.fundingSats + 1n,
    },
    prepared.depositPubkeys,
  );
  assert.deepEqual(
    alteredPrevoutVerification.signaturesByKey,
    [false, false, false],
    'BitGo must reject signatures when the prevout amount changes',
  );

  console.log(
    JSON.stringify(
      {
        changedOutputRejectedBeforeSigning: true,
        changedLocktimeRejectedBeforeSigning: true,
        changedRbfPolicyRejectedBeforeSigning: true,
        changedVersionRejectedBeforeSigning: true,
        duplicateDepositVoutRejected: true,
        changedRecipientAmountInvalidatesSignatures: true,
        changedPrevoutAmountInvalidatesSignatures: true,
      },
      null,
      2,
    ),
  );
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
