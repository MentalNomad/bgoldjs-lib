import * as assert from 'assert';
import { readFileSync } from 'node:fs';
import { describe, it } from 'mocha';
import { BlockGold, Transaction } from 'bitcoinjs-lib';
import { verifyEquihash } from 'bitcoinjs-lib/src/equihash';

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
  powLimit:
    '0x0007ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
  powLimitLegacy:
    '0x00000000ffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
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
      assert.strictEqual(block.getId(testnet), fixture.id);
      assert.strictEqual(block.toHex(true), hex.toLowerCase());
      assert.strictEqual(block.checkProofOfWork(true, testnet), true);
    });
  }

  it('verifies Core21 regtest Equihash parameter changes and rejects mutations', () => {
    const regtest = {
      forkHeight: 2000,
      powLimit:
        '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
      powLimitLegacy:
        '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
      equihashForkHeight: 2001,
      equihashLegacy: { n: 48, k: 5, person: 'ZcashPoW' as const },
      equihash: { n: 96, k: 5, person: 'BgoldPoW' as const },
    };
    for (const [height, params] of [
      [2000, regtest.equihashLegacy],
      [2001, regtest.equihash],
      [2002, regtest.equihash],
    ] as const) {
      const hex = readFileSync(
        new URL(
          `./fixtures/btg-headers/regtest-core21/regtest-header-${height}.hex`,
          import.meta.url,
        ),
        'utf8',
      ).trim();
      const block = BlockGold.fromHex(hex);
      assert.strictEqual(block.height, height);
      assert.strictEqual(block.checkProofOfWork(true, regtest), true);
      block.solution = new Uint8Array(block.solution);
      block.solution[0] ^= 1;
      assert.strictEqual(block.checkProofOfWork(true, regtest), false);
      assert.strictEqual(params.n, height === 2000 ? 48 : 96);
    }
  });

  it('rejects a Bitcoin-format 80-byte header as BTG data', () => {
    assert.throws(() => BlockGold.fromBuffer(new Uint8Array(80)), /140 bytes/);
  });

  it('rejects targets above the pre-BTG proof-of-work limit', () => {
    const hex = readFileSync(
      new URL(
        './fixtures/btg-headers/testnet-v3-height-6048.hex',
        import.meta.url,
      ),
      'utf8',
    ).trim();
    const block = BlockGold.fromHex(hex);
    block.bits = 0x207fffff;
    assert.strictEqual(
      block.checkProofOfWork(false, { ...testnet, forkHeight: 10000 }),
      false,
    );
  });

  it('requires a single 32-byte coinbase witness reserved value', () => {
    const coinbase = new Transaction();
    coinbase.addInput(new Uint8Array(32), 0xffffffff);
    coinbase.addOutput(new Uint8Array(0), 1n);
    coinbase.ins[0].witness = [new Uint8Array(32), new Uint8Array(1)];
    assert.throws(
      () => BlockGold.calculateMerkleRoot([coinbase], true),
      /Invalid coinbase witness reserved value/,
    );

    coinbase.ins[0].witness = [new Uint8Array(32), new Uint8Array(1)];
    coinbase.addOutput(
      Uint8Array.from([
        0x6a,
        0x24,
        0xaa,
        0x21,
        0xa9,
        0xed,
        ...new Uint8Array(32),
      ]),
      0n,
    );
    const witnessSpend = new Transaction();
    witnessSpend.addInput(new Uint8Array(32), 0);
    witnessSpend.addOutput(new Uint8Array(0), 1n);
    witnessSpend.ins[0].witness = [new Uint8Array([1])];
    const block = new BlockGold();
    block.transactions = [coinbase, witnessSpend];
    block.merkleRoot = BlockGold.calculateMerkleRoot(block.transactions);
    assert.strictEqual(block.checkTxRoots(), false);
  });

  it('decodes only canonical positive 256-bit compact targets', () => {
    assert.strictEqual(
      Buffer.from(BlockGold.calculateTarget(0x1d00ffff)).toString('hex'),
      '00000000ffff0000000000000000000000000000000000000000000000000000',
    );
    assert.strictEqual(
      Buffer.from(BlockGold.calculateTarget(0x01010000)).toString('hex'),
      '00'.repeat(31) + '01',
    );
    assert.strictEqual(
      Buffer.from(BlockGold.calculateTarget(0x2100ffff)).toString('hex'),
      'ffff' + '00'.repeat(30),
    );
    for (const bits of [
      0x1d80ffff,
      0x1d000000,
      0x1c0000ff,
      0x01003456,
      0x21010000,
      0x22000100,
      0x23000001,
      0x01123456,
      0x220000ff,
      0x1d00ffff + 0.5,
      0x11d00ffff,
      0x1d00ffff - 0x100000000,
    ]) {
      assert.throws(() => BlockGold.calculateTarget(bits), /compact target/);
      const block = new BlockGold();
      block.height = 14300;
      block.bits = bits;
      assert.throws(
        () => block.checkProofOfWork(true, testnet),
        /compact target/,
      );
    }
  });

  it('roundtrips an archived full block and validates its transaction roots', () => {
    const raw = readFileSync(
      new URL('./fixtures/btg-headers/block-14300.bin', import.meta.url),
    );
    const block = BlockGold.fromBuffer(raw);
    assert.strictEqual(block.height, 14300);
    assert.strictEqual(block.transactions?.length, 11);
    assert.deepStrictEqual(Buffer.from(block.toBuffer()), raw);
    assert.strictEqual(block.checkTxRoots(), true);
    assert.strictEqual(block.hasWitness(), true);
    assert.strictEqual(raw.length, 2932);

    const stripped = block.toBuffer(false, false, false);
    assert.strictEqual(stripped.length, 2896);
    assert.strictEqual(stripped.length, block.byteLength(false, false));
    assert.ok(stripped.length < raw.length);
    const strippedBlock = BlockGold.fromBuffer(stripped);
    assert.strictEqual(strippedBlock.hasWitness(), false);
    assert.deepStrictEqual(
      Buffer.from(strippedBlock.toBuffer()),
      Buffer.from(stripped),
    );
    assert.strictEqual(block.weight(), stripped.length * 3 + raw.length);
    assert.strictEqual(block.weight(), 11620);
    assert.strictEqual(
      block.toHex(false, false, false).length,
      stripped.length * 2,
    );
  });

  it('rejects a commitment output whose coinbase witness reserved value is missing', () => {
    const raw = readFileSync(
      new URL('./fixtures/btg-headers/block-14300.bin', import.meta.url),
    );
    const block = BlockGold.fromBuffer(raw);
    assert.strictEqual(block.hasWitnessCommit(), true);
    block.transactions![0].ins[0].witness = [];
    assert.strictEqual(block.hasWitnessCommit(), true);
    assert.strictEqual(block.checkTxRoots(), false);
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

  it('directly rejects malformed proofs without a PoW-target short circuit', () => {
    for (const fixture of fixtures.slice(1)) {
      const hex = readFileSync(
        new URL(`./fixtures/btg-headers/${fixture.file}`, import.meta.url),
        'utf8',
      ).trim();
      const block = BlockGold.fromHex(hex);
      const params =
        fixture.height < 14300 ? testnet.equihashLegacy : testnet.equihash;
      const header = block.toBuffer(true).subarray(0, 140);
      assert.strictEqual(verifyEquihash(header, block.solution, params), true);
      const changed = Uint8Array.from(block.solution);
      changed[0] ^= 1;
      assert.strictEqual(verifyEquihash(header, changed, params), false);
      assert.strictEqual(
        verifyEquihash(header, new Uint8Array(block.solution.length), params),
        false,
      );
      const indexBits = params.n / (params.k + 1) + 1;
      const bits = Array.from(block.solution, byte =>
        byte.toString(2).padStart(8, '0'),
      ).join('');
      const reordered =
        bits.slice(indexBits, indexBits * 2) +
        bits.slice(0, indexBits) +
        bits.slice(indexBits * 2);
      const swapped = Uint8Array.from(
        { length: block.solution.length },
        (_, i) => parseInt(reordered.slice(i * 8, i * 8 + 8), 2),
      );
      assert.strictEqual(verifyEquihash(header, swapped, params), false);
      assert.strictEqual(
        verifyEquihash(header, block.solution, {
          ...params,
          person: params.person === 'ZcashPoW' ? 'BgoldPoW' : 'ZcashPoW',
        }),
        false,
      );
    }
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
        /Non.?canonical CompactSize/i,
      );
    }
  });
});
