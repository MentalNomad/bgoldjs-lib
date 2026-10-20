import * as assert from 'assert';
import { describe, it } from 'mocha';
import { Block, Transaction } from 'bitcoinjs-lib';

describe('Merkle mutation ambiguity', () => {
  function transaction(tag: number): Transaction {
    const tx = new Transaction();
    tx.addInput(new Uint8Array(32).fill(tag), 0);
    tx.addOutput(Uint8Array.of(0x6a), 0n);
    return tx;
  }

  it('accepts odd padding but rejects a duplicated last transaction with the same root', () => {
    // Core's mutation rule distinguishes [A,B,C] from [A,B,C,C], even
    // though Bitcoin's Merkle construction gives the same root to both.
    const txs = [transaction(1), transaction(2), transaction(3)];
    const original = new Block();
    original.transactions = txs;
    original.merkleRoot = Block.calculateMerkleRoot(txs);
    assert.strictEqual(original.checkTxRoots(), true);
    const mutated = new Block();
    mutated.transactions = [...txs, txs[2]];
    mutated.merkleRoot = original.merkleRoot;
    assert.deepStrictEqual(
      Block.calculateMerkleRoot(mutated.transactions),
      original.merkleRoot,
    );
    assert.strictEqual(mutated.checkTxRoots(), false);
  });

  it('rejects equal internal subtrees as well as equal leaves', () => {
    const a = transaction(1);
    const b = transaction(2);
    const block = new Block();
    block.transactions = [a, b, a, b];
    block.merkleRoot = Block.calculateMerkleRoot(block.transactions);
    assert.strictEqual(block.checkTxRoots(), false);
  });
});
