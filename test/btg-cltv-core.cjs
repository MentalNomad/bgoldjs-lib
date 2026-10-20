/* Real BTG Core CLTV regression. Use only the project-owned, disconnected regtest node. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const sdk = require(process.env.BGOLD_SDK_PATH || '../src/cjs/index.cjs');
const ecc = require('tiny-secp256k1');
const { ECPairFactory } = require('ecpair');
const ECPair = ECPairFactory(ecc);
const bytes = hex => Uint8Array.from(Buffer.from(hex, 'hex'));
const hex = value => Buffer.from(value).toString('hex');
const network = sdk.networks.bitcoingoldregtest;
const endpoint = new URL(
  process.env.BGOLD_RPC_URL ||
    'http://bgold-sdk-test:public-isolated-sdk-test-only@127.0.0.1:20443/',
);
assert.equal(endpoint.protocol, 'http:');
assert.ok(
  ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname),
  'loopback RPC required',
);
const authorization = Buffer.from(
  `${decodeURIComponent(endpoint.username)}:${decodeURIComponent(endpoint.password)}`,
).toString('base64');
endpoint.username = endpoint.password = '';
async function rpc(method, ...params) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authorization}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      jsonrpc: '1.0',
      id: 'bgold-cltv-test',
      method,
      params,
    }),
    signal: AbortSignal.timeout(240000),
  });
  const body = await response.json();
  if (body.error) throw new Error(`${method}: ${JSON.stringify(body.error)}`);
  return body.result;
}

const evidencePath =
  process.env.BGOLD_CLTV_EVIDENCE ||
  path.resolve(__dirname, '../../logs/btg-cltv-core.json');
const records = {
  started: new Date().toISOString(),
  status: 'running',
  cases: [],
  negatives: [],
};
function saveEvidence() {
  fs.mkdirSync(path.dirname(evidencePath), { recursive: true });
  fs.writeFileSync(evidencePath, `${JSON.stringify(records, null, 2)}\n`);
}
const validator = (pubkey, hash, signature) =>
  ecc.verify(hash, pubkey, signature);

function paymentForWrapper(kind, redeem, network) {
  switch (kind) {
    case 'p2sh':
      return sdk.payments.p2sh({ redeem, network });
    case 'p2wsh':
      return sdk.payments.p2wsh({ redeem, network });
    case 'p2sh-p2wsh':
      return sdk.payments.p2sh({
        redeem: sdk.payments.p2wsh({ redeem, network }),
        network,
      });
    default:
      throw new Error(`Unknown wrapper ${kind}`);
  }
}

function inputScripts(kind, redeem) {
  if (kind === 'p2sh') return { redeemScript: redeem.output };
  if (kind === 'p2wsh') return { witnessScript: redeem.output };
  const witness = sdk.payments.p2wsh({ redeem, network });
  return { redeemScript: witness.output, witnessScript: redeem.output };
}

function recordNegative(label, psbt, expectedMessage) {
  try {
    psbt.validateSignaturesOfInput(0, validator);
  } catch (error) {
    assert.match(String(error.message), expectedMessage);
    records.negatives.push({ label, rejected: true, reason: error.message });
    return;
  }
  throw new Error(`${label} mutation unexpectedly passed SDK validation`);
}

async function run() {
  const chainInfo = await rpc('getblockchaininfo');
  const networkInfo = await rpc('getnetworkinfo');
  let deploymentInfo;
  try {
    deploymentInfo = await rpc('getdeploymentinfo');
  } catch {
    deploymentInfo = null;
  }
  assert.equal(chainInfo.chain, 'regtest');
  assert.equal(await rpc('getconnectioncount'), 0, 'isolated regtest required');
  records.core = {
    version: networkInfo.version,
    subversion: networkInfo.subversion,
    protocolVersion: networkInfo.protocolversion,
    chain: chainInfo.chain,
    initialHeight: chainInfo.blocks,
    softforks: chainInfo.softforks,
    deployments: chainInfo.deployments,
    deploymentInfo,
  };
  try {
    records.sdkRevision = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf8',
    }).trim();
  } catch {
    records.sdkRevision =
      process.env.BGOLD_SDK_REVISION || 'unknown-installed-package';
  }
  records.sdkVersion = require('../package.json').version;

  const keys = [0x11, 0x22].map(value =>
    ECPair.fromPrivateKey(new Uint8Array(32).fill(value), { network }),
  );
  const fundingKey = keys[0];
  const fundingPayment = sdk.payments.p2pkh({
    pubkey: fundingKey.publicKey,
    network,
  });
  let tip = await rpc('getblockcount');
  if (tip < 2002) {
    await rpc('generatetoaddress', 2002 - tip, fundingPayment.address);
    tip = await rpc('getblockcount');
  }

  const sighashModes = [
    [0x41, 'all'],
    [0x42, 'none'],
    [0x43, 'single'],
    [0xc1, 'all-anyonecanpay'],
    [0xc2, 'none-anyonecanpay'],
    [0xc3, 'single-anyonecanpay'],
  ];
  for (const wrapper of ['p2sh', 'p2wsh', 'p2sh-p2wsh']) {
    const baseHeight = await rpc('getblockcount');
    const targetHeight = baseHeight + 106;
    const redeem = sdk.payments.p2cltvms({
      locktime: targetHeight,
      m: 2,
      pubkeys: keys.map(key => key.publicKey),
      network,
    });
    const outer = paymentForWrapper(wrapper, redeem, network);
    const fundingBlockHash = (
      await rpc('generatetoaddress', 1, outer.address)
    )[0];
    const block = await rpc('getblock', fundingBlockHash, 2);
    const rawFunding = await rpc(
      'getrawtransaction',
      block.tx[0].txid,
      false,
      fundingBlockHash,
    );
    const fundingTx = sdk.Transaction.fromHex(rawFunding);
    const vout = fundingTx.outs.findIndex(
      output => hex(output.script) === hex(outer.output),
    );
    assert.ok(vout >= 0, `Core-funded ${wrapper} CLTV output found`);
    await rpc('generatetoaddress', 101, fundingPayment.address);

    const tipBefore = await rpc('getblockcount');
    assert.equal(targetHeight, tipBefore + 4);
    const scripts = inputScripts(wrapper, redeem);
    const signedCases = [];
    for (const [sighashType, sighashName] of sighashModes) {
      const psbt = new sdk.Psbt({ network });
      psbt.setLocktime(targetHeight);
      psbt.addInput({
        hash: fundingTx.getId(),
        index: vout,
        sequence: 0xfffffffe,
        sighashType,
        ...(wrapper === 'p2sh'
          ? { nonWitnessUtxo: bytes(rawFunding) }
          : {
              witnessUtxo: {
                script: outer.output,
                value: fundingTx.outs[vout].value,
              },
            }),
        ...scripts,
      });
      psbt.addOutput({
        address: fundingPayment.address,
        value: fundingTx.outs[vout].value - 10_000n,
      });
      psbt.signInput(0, keys[0], [sighashType]);
      psbt.signInput(0, keys[1], [sighashType]);
      assert.ok(psbt.validateSignaturesOfInput(0, validator));
      psbt.finalizeInput(0);
      assert.ok(psbt.validateSignaturesOfInput(0, validator));
      const raw = psbt.extractTransaction().toHex();
      const premature = (await rpc('testmempoolaccept', [raw]))[0];
      assert.equal(premature.allowed, false, JSON.stringify(premature));
      assert.match(premature['reject-reason'], /non-final|locktime/i);
      signedCases.push({ psbt, raw, sighashType, sighashName, premature });
      records.cases.push({
        wrapper,
        sighashType,
        sighashName,
        txid: sdk.Transaction.fromHex(raw).getId(),
        raw,
        beforeMaturity: {
          allowed: premature.allowed,
          reason: premature['reject-reason'],
        },
      });
    }

    // Public PSBT setters intentionally refuse transaction mutation after signing.
    // Mutate only the test copy's cached unsigned transaction so finalized validation
    // is tested against corrupted serialized transaction context without weakening APIs.
    const validPsbt = signedCases[0].psbt;
    const lowerLocktime = sdk.Psbt.fromBase64(validPsbt.toBase64(), {
      network,
    });
    lowerLocktime.__CACHE.__TX.locktime = targetHeight - 1;
    recordNegative(
      `${wrapper}:locktime-below-operand`,
      lowerLocktime,
      /below CLTV/,
    );
    const wrongType = sdk.Psbt.fromBase64(validPsbt.toBase64(), { network });
    wrongType.__CACHE.__TX.locktime = 500_000_000 + targetHeight;
    recordNegative(
      `${wrapper}:locktime-wrong-type`,
      wrongType,
      /mismatched CLTV locktime type/,
    );
    const finalSequence = sdk.Psbt.fromBase64(validPsbt.toBase64(), {
      network,
    });
    finalSequence.__CACHE.__TX.ins[0].sequence = 0xffffffff;
    recordNegative(
      `${wrapper}:final-sequence`,
      finalSequence,
      /final sequence/,
    );

    await rpc(
      'generatetoaddress',
      targetHeight - tipBefore,
      fundingPayment.address,
    );
    for (const item of signedCases) {
      const maturityResult = (await rpc('testmempoolaccept', [item.raw]))[0];
      assert.ok(maturityResult.allowed, JSON.stringify(maturityResult));
      records.cases.find(
        itemRecord =>
          itemRecord.wrapper === wrapper &&
          itemRecord.sighashType === item.sighashType,
      ).atMaturity = { allowed: maturityResult.allowed };
    }

    // All six modes are independently checked by Core; broadcast/confirm one spend
    // per wrapper to avoid competing spends of the shared test UTXO.
    const allSpend = signedCases[0];
    const txid = sdk.Transaction.fromHex(allSpend.raw).getId();
    assert.equal(await rpc('sendrawtransaction', allSpend.raw), txid);
    const confirmation = (
      await rpc('generatetoaddress', 1, fundingPayment.address)
    )[0];
    const confirmed = await rpc('getrawtransaction', txid, true, confirmation);
    assert.ok(confirmed.confirmations >= 1);
    records.cases.push({
      wrapper,
      confirmed: txid,
      confirmation,
      confirmations: confirmed.confirmations,
    });
    saveEvidence();
  }

  records.finished = new Date().toISOString();
  records.status = 'passed';
  saveEvidence();
  console.log(
    `Core accepted and confirmed CLTV spends for all three wrappers.`,
  );
  console.log(`Evidence: ${evidencePath}`);
}

run().catch(error => {
  records.status = 'failed';
  records.finished = new Date().toISOString();
  records.error = { message: error.message, stack: error.stack };
  try {
    saveEvidence();
  } catch (saveError) {
    console.error('Could not write CLTV evidence:', saveError);
  }
  console.error(error);
  process.exitCode = 1;
});
