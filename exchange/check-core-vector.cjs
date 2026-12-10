const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Transaction } = require('bgoldjs-lib');
const { buildExchangeExample } = require('./example.cjs');
const recorded = require('./core-result.json');

async function check() {
  const fundingHex = fs.readFileSync(path.join(__dirname, 'core-deposit.hex'), 'utf8');
  const payment = await buildExchangeExample(fundingHex);
  const confirmedHex = fs.readFileSync(path.join(__dirname, 'core-withdrawal.hex'), 'utf8').trim();
  assert.equal(payment.rawWithdrawalHex, confirmedHex);
  assert.equal(payment.funding.txid, recorded.funding.txid);
  assert.equal(payment.funding.vout, recorded.funding.vout);
  assert.equal(payment.withdrawalTxid, recorded.withdrawal.txid);
  const tx = Transaction.fromHex(payment.rawWithdrawalHex);
  const wtxid = Buffer.from(tx.getHash(true)).reverse().toString('hex');
  assert.equal(wtxid, recorded.withdrawal.wtxid, 'The witness must match the transaction Core confirmed');
  assert.equal(payment.feeSats, recorded.withdrawal.feeSats);
  console.log('Reproduced confirmed regtest withdrawal', wtxid);
}

check().catch(error => { console.error(error.message); process.exitCode = 1; });
