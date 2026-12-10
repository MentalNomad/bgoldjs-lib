'use strict';

// Public deterministic test keys and synthetic funds only. Never fund these keys.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sdk = require('bgoldjs-lib');
const tinySecp = require('tiny-secp256k1');
const { BIP32Factory } = require('bip32');
const { ECPairFactory } = require('ecpair');
const { Btg } = require('@bitgo/sdk-coin-btg');
const bitgoUtxo = require('@bitgo/utxo-lib');
const bitgoWasm = require('@bitgo/wasm-utxo');

const bip32 = BIP32Factory(tinySecp);
const ECPair = ECPairFactory(tinySecp);
const REGTEST = sdk.networks.bitcoingoldregtest;
const BTG_MAINNET = sdk.networks.bitcoingold;
const BITGO_MAINNET = bitgoUtxo.networks.bitcoingold;
const BITGO_COIN_VERSION = '2.8.69';
const BITGO_UTXO_VERSION = '11.25.3';
const BITGO_WASM_VERSION = '5.30.2';
const BitGoPsbt = bitgoWasm.fixedScriptWallet.BitGoPsbt;
const SIGHASH_ALL_FORKID = 0x41;
const TX_VERSION = 2;
const TX_LOCKTIME = 0;
const INPUT_SEQUENCE = 0xffffffff;
const DEPOSIT_CHAIN = 20;
const CHANGE_CHAIN = 21;
const ADDRESS_INDEX = 0;
const FUNDING_SATS = 5_000_000_000n;
const RECIPIENT_SATS = 1_000_000_000n;
const FEE_SATS = 10_000n;
const CHANGE_SATS = FUNDING_SATS - RECIPIENT_SATS - FEE_SATS;
const PUBLIC_WALLET_SEEDS = [0x11, 0x22, 0x33].map(byte =>
  new Uint8Array(32).fill(byte),
);

function deriveWallet() {
  const masterNodes = PUBLIC_WALLET_SEEDS.map(seed =>
    bip32.fromSeed(seed, BTG_MAINNET),
  );
  const xpubs = masterNodes.map(node => node.neutered().toBase58());
  const watchOnlyRoots = xpubs.map(xpub =>
    bip32.fromBase58(xpub, BTG_MAINNET),
  );
  return { masterNodes, xpubs, watchOnlyRoots };
}

function derivePubkeys(watchOnlyRoots, chain, index) {
  const path = `m/0/0/${chain}/${index}`;
  return watchOnlyRoots.map(root =>
    Buffer.from(root.derivePath(path).publicKey),
  );
}

function multisigPayment(pubkeys, network) {
  const witnessScript = Buffer.from(
    sdk.payments.p2ms({ m: 2, pubkeys, network }).output,
  );
  const payment = sdk.payments.p2wsh({
    redeem: { output: witnessScript, network },
    network,
  });
  return {
    address: payment.address,
    outputScript: Buffer.from(payment.output),
    witnessScript,
  };
}

async function deriveBitGoAddresses(xpubs, depositMainnet, changeMainnet) {
  // The v54.7.0 BTG module needs a BitGo client only for its base constructor.
  // deriveAddress() is local; this stub cannot make an API request.
  const coin = new Btg({ url: () => 'http://127.0.0.1' });
  assert.equal(coin.supportsAddressType('p2wsh'), true);
  assert.equal(coin.supportsAddressChain(DEPOSIT_CHAIN), true);
  assert.equal(coin.supportsAddressChain(CHANGE_CHAIN), true);

  const keychains = xpubs.map(pub => ({ pub }));
  const [deposit, change] = await Promise.all([
    coin.deriveAddress({
      keychains,
      chain: DEPOSIT_CHAIN,
      index: ADDRESS_INDEX,
    }),
    coin.deriveAddress({
      keychains,
      chain: CHANGE_CHAIN,
      index: ADDRESS_INDEX,
    }),
  ]);

  assert.equal(deposit.address, depositMainnet.address);
  assert.equal(change.address, changeMainnet.address);
  assert.deepEqual(
    bitgoUtxo.address.toOutputScript(deposit.address, BITGO_MAINNET),
    depositMainnet.outputScript,
  );
  assert.deepEqual(
    bitgoUtxo.address.toOutputScript(change.address, BITGO_MAINNET),
    changeMainnet.outputScript,
  );
  return { deposit: deposit.address, change: change.address };
}

function syntheticFundingTx(depositOutputScript) {
  const tx = new sdk.Transaction();
  tx.addInput(new Uint8Array(32), 0xffffffff);
  tx.setInputScript(0, Uint8Array.of(1, 1));
  tx.addOutput(depositOutputScript, FUNDING_SATS);
  return tx;
}

function loadFundingTx(rawHex, depositOutputScript) {
  if (rawHex === undefined) {
    return { tx: syntheticFundingTx(depositOutputScript), source: 'synthetic' };
  }
  assert.equal(typeof rawHex, 'string', 'funding transaction must be hex text');
  const normalizedHex = rawHex.replace(/\s+/g, '');
  assert.ok(normalizedHex.length > 0, 'funding transaction file is empty');
  assert.ok(normalizedHex.length <= 2_000_000, 'funding transaction is too large');
  assert.match(normalizedHex, /^(?:[0-9a-f]{2})+$/i, 'funding transaction must be raw hex');
  return {
    tx: sdk.Transaction.fromHex(normalizedHex),
    source: 'provided-file',
  };
}

function findUniqueDepositOutput(fundingTx, depositOutputScript) {
  const matchingVouts = fundingTx.outs.flatMap((output, vout) =>
    Buffer.from(output.script).equals(depositOutputScript) ? [vout] : [],
  );
  assert.equal(
    matchingVouts.length,
    1,
    `funding transaction must contain exactly one output to the deposit script; found ${matchingVouts.length}`,
  );
  const vout = matchingVouts[0];
  assert.equal(
    fundingTx.outs[vout].value,
    FUNDING_SATS,
    `deposit output must be exactly ${FUNDING_SATS} satoshis`,
  );
  return vout;
}

function verifyWithBitGo(rawHex, prevout, multisigPubkeys) {
  assert.equal(
    bitgoUtxo.bitgo.getDefaultSigHash(BITGO_MAINNET, 'p2wsh'),
    SIGHASH_ALL_FORKID,
    'BitGo BTG must use SIGHASH_ALL | FORKID (0x41)',
  );
  const tx = bitgoUtxo.bitgo.createTransactionFromBuffer(
    Buffer.from(rawHex, 'hex'),
    BITGO_MAINNET,
    { amountType: 'bigint' },
  );
  const signaturesByKey = bitgoUtxo.bitgo.verifySignatureWithPublicKeys(
    tx,
    0,
    [{ script: Buffer.from(prevout.script), value: BigInt(prevout.value) }],
    multisigPubkeys.map(key => Buffer.from(key)),
  );
  return { tx, signaturesByKey };
}

function assertWithdrawalIntent(psbt, expected) {
  assert.equal(psbt.txInputs.length, 1, 'withdrawal must have one input');
  assert.equal(psbt.txOutputs.length, 2, 'withdrawal must have recipient and change');
  assert.equal(psbt.version, expected.txVersion, 'transaction version changed');
  assert.equal(psbt.locktime, expected.txLocktime, 'transaction locktime changed');
  const txInput = psbt.txInputs[0];
  const input = psbt.data.inputs[0];
  assert.equal(
    Buffer.from(txInput.hash).reverse().toString('hex'),
    expected.fundingTxId,
    'funding outpoint txid changed',
  );
  assert.equal(txInput.index, expected.fundingVout, 'funding vout changed');
  assert.equal(txInput.sequence, expected.inputSequence, 'input sequence changed');
  assert.equal(input.sighashType, SIGHASH_ALL_FORKID, 'sighash type changed');
  assert.deepEqual(
    Buffer.from(input.witnessScript),
    expected.witnessScript,
    'wallet witness script changed',
  );
  assert.ok(input.nonWitnessUtxo, 'full funding transaction is required');
  assert.ok(input.witnessUtxo, 'witness prevout data is required');

  const fundingTx = sdk.Transaction.fromBuffer(
    Buffer.from(input.nonWitnessUtxo),
  );
  assert.equal(fundingTx.getId(), expected.fundingTxId, 'funding transaction id changed');
  assert.ok(expected.fundingVout < fundingTx.outs.length, 'funding vout is missing');
  const fundingOutput = fundingTx.outs[expected.fundingVout];
  assert.deepEqual(
    Buffer.from(fundingOutput.script),
    expected.depositOutputScript,
    'funding transaction script changed',
  );
  assert.equal(fundingOutput.value, expected.fundingSats, 'funding transaction amount changed');
  assert.deepEqual(
    Buffer.from(input.witnessUtxo.script),
    expected.depositOutputScript,
    'witness prevout script changed',
  );
  assert.equal(input.witnessUtxo.value, expected.fundingSats, 'witness prevout amount changed');

  const [recipient, change] = psbt.txOutputs;
  assert.deepEqual(
    Buffer.from(recipient.script),
    expected.recipientScript,
    'recipient script changed',
  );
  assert.equal(recipient.value, expected.recipientSats, 'recipient amount changed');
  assert.deepEqual(
    Buffer.from(change.script),
    expected.changeScript,
    'wallet change script changed',
  );
  assert.equal(change.value, expected.changeSats, 'wallet change amount changed');
  const outputTotal = psbt.txOutputs.reduce(
    (total, output) => total + BigInt(output.value),
    0n,
  );
  assert.equal(expected.fundingSats - outputTotal, expected.feeSats, 'fee changed');

  assert.equal(
    (input.partialSig || []).length,
    0,
    'signer input must be unsigned before intent validation',
  );
  assert.equal(input.finalScriptSig, undefined, 'signer input is already finalized');
  assert.equal(input.finalScriptWitness, undefined, 'signer input is already finalized');
  assert.equal(
    (input.bip32Derivation || []).length,
    expected.derivations.length,
    'wallet key derivations changed',
  );
  for (const derivation of expected.derivations) {
    const matched = input.bip32Derivation.find(entry =>
      Buffer.from(entry.pubkey).equals(derivation.pubkey),
    );
    assert.ok(matched, 'wallet key derivation is missing');
    assert.deepEqual(
      Buffer.from(matched.masterFingerprint),
      derivation.masterFingerprint,
      'wallet key fingerprint changed',
    );
    assert.equal(matched.path, derivation.path, 'wallet derivation path changed');
  }
  return true;
}

function signCheckedInput(psbt, expected, keyPair) {
  assertWithdrawalIntent(psbt, expected);
  psbt.signInput(0, keyPair);
  return psbt;
}

async function prepareExchangeExample(rawFundingHex) {
  assert.equal(REGTEST.bech32, 'btgrt');
  const { masterNodes, xpubs, watchOnlyRoots } = deriveWallet();
  const depositPubkeys = derivePubkeys(
    watchOnlyRoots,
    DEPOSIT_CHAIN,
    ADDRESS_INDEX,
  );
  const changePubkeys = derivePubkeys(
    watchOnlyRoots,
    CHANGE_CHAIN,
    ADDRESS_INDEX,
  );
  const depositMainnet = multisigPayment(depositPubkeys, BTG_MAINNET);
  const changeMainnet = multisigPayment(changePubkeys, BTG_MAINNET);
  const deposit = multisigPayment(depositPubkeys, REGTEST);
  const change = multisigPayment(changePubkeys, REGTEST);
  const bitgoAddresses = await deriveBitGoAddresses(
    xpubs,
    depositMainnet,
    changeMainnet,
  );

  // Re-encoding changes only the address string. The output scripts remain equal.
  assert.deepEqual(deposit.outputScript, depositMainnet.outputScript);
  assert.deepEqual(change.outputScript, changeMainnet.outputScript);
  assert.equal(
    bitgoUtxo.address.toOutputScript(bitgoAddresses.deposit, BITGO_MAINNET).toString('hex'),
    deposit.outputScript.toString('hex'),
  );

  const { tx: fundingTx, source } = loadFundingTx(
    rawFundingHex,
    deposit.outputScript,
  );
  const fundingVout = findUniqueDepositOutput(fundingTx, deposit.outputScript);
  const prevout = fundingTx.outs[fundingVout];
  const recipientKey = ECPair.fromPrivateKey(
    new Uint8Array(32).fill(0x44),
    { network: REGTEST },
  );
  const recipient = sdk.payments.p2wpkh({
    pubkey: recipientKey.publicKey,
    network: REGTEST,
  });

  const unsigned = new sdk.Psbt({ network: REGTEST })
    .setVersion(TX_VERSION)
    .setLocktime(TX_LOCKTIME)
    .addInput({
      hash: fundingTx.getId(),
      index: fundingVout,
      sequence: INPUT_SEQUENCE,
      nonWitnessUtxo: fundingTx.toBuffer(),
      witnessUtxo: prevout,
      witnessScript: deposit.witnessScript,
      sighashType: SIGHASH_ALL_FORKID,
      bip32Derivation: depositPubkeys.map((pubkey, index) => ({
        pubkey,
        masterFingerprint: Buffer.from(watchOnlyRoots[index].fingerprint),
        path: `m/0/0/${DEPOSIT_CHAIN}/${ADDRESS_INDEX}`,
      })),
    })
    .addOutput({ address: recipient.address, value: RECIPIENT_SATS })
    .addOutput({ address: change.address, value: CHANGE_SATS });

  const derivations = depositPubkeys.map((pubkey, index) => ({
    pubkey,
    masterFingerprint: Buffer.from(watchOnlyRoots[index].fingerprint),
    path: `m/0/0/${DEPOSIT_CHAIN}/${ADDRESS_INDEX}`,
  }));
  const expectedIntent = {
    fundingTxId: fundingTx.getId(),
    fundingVout,
    fundingSats: FUNDING_SATS,
    txVersion: TX_VERSION,
    txLocktime: TX_LOCKTIME,
    inputSequence: INPUT_SEQUENCE,
    depositOutputScript: deposit.outputScript,
    witnessScript: deposit.witnessScript,
    recipientScript: Buffer.from(recipient.output),
    recipientSats: RECIPIENT_SATS,
    changeScript: change.outputScript,
    changeSats: CHANGE_SATS,
    feeSats: FEE_SATS,
    derivations,
  };
  assertWithdrawalIntent(unsigned, expectedIntent);
  return {
    masterNodes,
    xpubs,
    depositPubkeys,
    deposit,
    change,
    bitgoAddresses,
    fundingTx,
    fundingVout,
    prevout,
    source,
    recipient,
    unsigned,
    expectedIntent,
  };
}

async function buildExchangeExample(rawFundingHex) {
  const prepared = await prepareExchangeExample(rawFundingHex);
  const {
    masterNodes,
    xpubs,
    depositPubkeys,
    deposit,
    change,
    bitgoAddresses,
    fundingTx,
    fundingVout,
    prevout,
    source,
    recipient,
    unsigned,
    expectedIntent,
  } = prepared;

  // Each signer starts from the same unsigned PSBT and holds a separate key.
  const signerIndices = [0, 1];
  const signedPsbt = signerIndices.map(index => {
    const child = masterNodes[index].derivePath(
      `m/0/0/${DEPOSIT_CHAIN}/${ADDRESS_INDEX}`,
    );
    const keyPair = ECPair.fromPrivateKey(child.privateKey, { network: REGTEST });
    assert.deepEqual(Buffer.from(keyPair.publicKey), depositPubkeys[index]);
    const partial = sdk.Psbt.fromBase64(unsigned.toBase64(), { network: REGTEST });
    return signCheckedInput(partial, expectedIntent, keyPair);
  });
  const combined = sdk.Psbt.fromBase64(signedPsbt[0].toBase64(), {
    network: REGTEST,
  }).combine(signedPsbt[1]);
  assert.equal(combined.data.inputs[0].partialSig.length, 2);
  assert.ok(
    combined.validateSignaturesOfAllInputs((pubkey, hash, signature) =>
      tinySecp.verify(hash, pubkey, signature),
    ),
  );
  const bitgoPsbt = BitGoPsbt.fromBytes(
    Buffer.from(combined.toBuffer()),
    'btg',
  );
  const bitgoWasmVerifiedByXpub = xpubs.map(xpub =>
    bitgoPsbt.verifySignature(0, xpub),
  );
  assert.deepEqual(bitgoWasmVerifiedByXpub, [true, true, false]);
  for (const partial of combined.data.inputs[0].partialSig) {
    assert.equal(partial.signature.at(-1), SIGHASH_ALL_FORKID);
  }
  combined.finalizeAllInputs();
  assert.equal(combined.getFee(), FEE_SATS);
  const finalTx = combined.extractTransaction();
  const rawWithdrawalHex = finalTx.toHex();

  const { tx: bitgoTx, signaturesByKey } = verifyWithBitGo(
    rawWithdrawalHex,
    { script: deposit.outputScript, value: prevout.value },
    depositPubkeys,
  );
  assert.equal(bitgoTx.ins.length, 1);
  assert.equal(bitgoTx.outs.length, 2);
  assert.equal(bitgoTx.ins[0].index, fundingVout);
  assert.equal(
    Buffer.from(bitgoTx.ins[0].hash).reverse().toString('hex'),
    fundingTx.getId(),
  );
  assert.deepEqual(bitgoTx.outs[0].script, Buffer.from(recipient.output));
  assert.deepEqual(bitgoTx.outs[1].script, change.outputScript);
  assert.equal(bitgoTx.outs[0].value, RECIPIENT_SATS);
  assert.equal(bitgoTx.outs[1].value, CHANGE_SATS);
  assert.deepEqual(signaturesByKey, [true, true, false]);

  return {
    mode: source === 'synthetic' ? 'synthetic-offline' : 'funding-tx-file',
    network: 'BTG regtest (offline; disconnected Core optional)',
    wallet: {
      scriptType: 'native P2WSH 2-of-3 multisig',
      derivation: 'BitGo fixed-script 0/0/{chain}/{index}',
      threshold: 2,
      keyCount: 3,
      xpubs,
      deposit: {
        chain: DEPOSIT_CHAIN,
        index: ADDRESS_INDEX,
        address: deposit.address,
        scriptPubKeyHex: deposit.outputScript.toString('hex'),
        witnessScriptHex: deposit.witnessScript.toString('hex'),
        amountSats: FUNDING_SATS.toString(),
        bitgoMainnetAddress: bitgoAddresses.deposit,
      },
      change: {
        chain: CHANGE_CHAIN,
        index: ADDRESS_INDEX,
        address: change.address,
        scriptPubKeyHex: change.outputScript.toString('hex'),
        amountSats: CHANGE_SATS.toString(),
        bitgoMainnetAddress: bitgoAddresses.change,
      },
    },
    funding: {
      txid: fundingTx.getId(),
      vout: fundingVout,
      valueSats: prevout.value.toString(),
      source,
    },
    recipient: {
      address: recipient.address,
      scriptPubKeyHex: Buffer.from(recipient.output).toString('hex'),
      amountSats: RECIPIENT_SATS.toString(),
    },
    feeSats: FEE_SATS.toString(),
    transaction: {
      version: TX_VERSION,
      locktime: TX_LOCKTIME,
      inputSequence: INPUT_SEQUENCE,
      rbf: false,
    },
    signatures: {
      threshold: 2,
      independentSigners: signerIndices.length,
      sighashSuffix: '41',
      bitgoVerifiedByWalletKey: signaturesByKey,
      bitgoWasmVerifiedByXpub: bitgoWasmVerifiedByXpub,
    },
    bitgoCrossCheck: {
      module: `@bitgo/sdk-coin-btg@${BITGO_COIN_VERSION}`,
      wasmUtxo: `@bitgo/wasm-utxo@${BITGO_WASM_VERSION}`,
      digestVerifier: `@bitgo/utxo-lib@${BITGO_UTXO_VERSION}`,
      partialPsbtVerifier: `@bitgo/wasm-utxo@${BITGO_WASM_VERSION} BitGoPsbt.verifySignature`,
      mainnetDepositAddressMatches: true,
      mainnetChangeAddressMatches: true,
      identicalRegtestOutputScripts: true,
    },
    withdrawalTxid: finalTx.getId(),
    withdrawalWtxid: Buffer.from(finalTx.getHash(true))
      .reverse()
      .toString('hex'),
    rawWithdrawalHex,
  };
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--funding-tx' || arg === '--raw-out') {
      const value = argv[i + 1];
      assert.ok(value && !value.startsWith('--'), `${arg} requires a path`);
      if (arg === '--funding-tx') options.fundingTxPath = value;
      else options.rawOutPath = value;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    console.log(
      'Usage: node example.cjs [--funding-tx raw-transaction-hex-file] [--raw-out withdrawal-hex-file]',
    );
    return;
  }
  const rawFundingHex = options.fundingTxPath
    ? fs.readFileSync(path.resolve(options.fundingTxPath), 'utf8')
    : undefined;
  const result = await buildExchangeExample(rawFundingHex);
  if (options.rawOutPath) {
    fs.writeFileSync(
      path.resolve(options.rawOutPath),
      `${result.rawWithdrawalHex}\n`,
      'utf8',
    );
  }
  console.log(JSON.stringify(result, null, 2));
}

if (require.main === module) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {
  assertWithdrawalIntent,
  buildExchangeExample,
  findUniqueDepositOutput,
  prepareExchangeExample,
  signCheckedInput,
  verifyWithBitGo,
};
