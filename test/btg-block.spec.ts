import * as assert from 'assert';
import { readFileSync } from 'node:fs';
import { describe, it } from 'mocha';
import { BlockGold, Transaction } from 'bitcoinjs-lib';

const fixtures = [
  {
    file: 'testnet-v3-height-0.hex',
    height: 0,
    id: '00000000e0781ebe24b91eedc293adfea2f557b53ec379e78959de3853e6f9f6',
  },
  {
    file: 'testnet-v3-height-6048.hex',
    height: 6048,
    id: '000091d191c0a1e2c576d602d1cb8ca370449ebd71a34476aaca20dec8bc424d',
  },
  {
    file: 'testnet-v3-height-14300.hex',
    height: 14300,
    id: '0004171c096c6a77949455d57399f2c9eeadec83bbe4307cf7db00b2369da39a',
  },
];
const testnet = {
  forkHeight: 1,
  equihashForkHeight: 14300,
  equihashLegacy: { n: 200, k: 9, person: 'ZcashPoW' as const },
  equihash: { n: 144, k: 5, person: 'BgoldPoW' as const },
};

describe('BTG extended block headers', () => {
  for (const fixture of fixtures) {
    it(`parses and hashes archive header at height ${fixture.height}`, () => {
      const hex = readFileSync(
        new URL(`./fixtures/btg-headers/${fixture.file}`, import.meta.url),
        'utf8',
      ).trim();
      const block = BlockGold.fromHex(hex);
      assert.strictEqual(block.height, fixture.height);
      assert.strictEqual(block.getId({ forkHeight: 1 }), fixture.id);
      assert.strictEqual(block.toHex(true), hex.toLowerCase());
      assert.strictEqual(block.checkProofOfWork(true, testnet), true);
    });
  }

  it('rejects a Bitcoin-format 80-byte header as BTG data', () => {
    assert.throws(() => BlockGold.fromBuffer(new Uint8Array(80)), /140 bytes/);
  });

  it('decodes only canonical positive 256-bit compact targets', () => {
    assert.strictEqual(
      Buffer.from(BlockGold.calculateTarget(0x1d00ffff)).toString('hex'),
      '00000000ffff0000000000000000000000000000000000000000000000000000',
    );
    for (const bits of [0x1d80ffff, 0x1d000000, 0x1c0000ff, 0x23000001])
      assert.throws(() => BlockGold.calculateTarget(bits));
  });

  it('roundtrips an archived full block and validates its transaction roots', () => {
    const raw = readFileSync(
      new URL('./fixtures/btg-headers/block-14300.bin', import.meta.url),
    );
    const block = BlockGold.fromBuffer(raw);
    assert.strictEqual(block.height, 14300);
    assert.strictEqual(block.transactions?.length, 11);
    assert.deepStrictEqual(block.toBuffer(), raw);
    assert.strictEqual(block.checkTxRoots(), true);
    assert.strictEqual(block.hasWitness(), true);
    assert.strictEqual(raw.length, 2932);

    const stripped = block.toBuffer(false, false, false);
    assert.strictEqual(stripped.length, 2896);
    assert.strictEqual(stripped.length, block.byteLength(false, false));
    assert.ok(stripped.length < raw.length);
    const strippedBlock = BlockGold.fromBuffer(stripped);
    assert.strictEqual(strippedBlock.hasWitness(), false);
    assert.deepStrictEqual(strippedBlock.toBuffer(), stripped);
    assert.strictEqual(block.weight(), stripped.length * 3 + raw.length);
    assert.strictEqual(block.weight(), 11620);
    assert.strictEqual(
      block.toHex(false, false, false).length,
      stripped.length * 2,
    );
  });

  it('marks duplicate merkle siblings and makes root validation reject the mutated tree', () => {
    const tx = new Transaction();
    tx.addInput(new Uint8Array(32), 0);
    tx.addOutput(new Uint8Array(0), 1n);
    const mutation = { value: false };
    const root = BlockGold.calculateMerkleRoot([tx, tx], false, mutation);
    assert.strictEqual(mutation.value, true);
    const block = new BlockGold();
    block.transactions = [tx, tx];
    block.merkleRoot = root;
    assert.strictEqual(block.checkTxRoots(), false);
  });

  it('rejects proof mutations, incorrect Equihash personalization, and noncanonical solution lengths', () => {
    for (const fixture of fixtures.slice(1)) {
      const hex = readFileSync(
        new URL(`./fixtures/btg-headers/${fixture.file}`, import.meta.url),
        'utf8',
      ).trim();
      const block = BlockGold.fromHex(hex);
      block.solution = new Uint8Array(block.solution);
      block.solution[0] ^= 1;
      assert.strictEqual(block.checkProofOfWork(true, testnet), false);

      const wrongSalt = {
        ...testnet,
        equihashLegacy: { n: 200, k: 9, person: 'BgoldPoW' as const },
        equihash: { n: 144, k: 5, person: 'ZcashPoW' as const },
      };
      assert.strictEqual(
        BlockGold.fromHex(hex).checkProofOfWork(true, wrongSalt),
        false,
      );
      assert.throws(
        () => BlockGold.fromHex(hex.slice(0, 280) + 'fd6400' + hex.slice(282)),
        /Noncanonical CompactSize/,
      );
    }
  });
});
