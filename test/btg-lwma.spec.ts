import * as assert from 'assert';
import { describe, it } from 'mocha';
import { BlockGold, lwma } from 'bitcoinjs-lib';
import vectors from './fixtures/btg-lwma-context.json';
import forkVectors from './fixtures/btg-headers/regtest-core21/mainnet-fork-lwma-context.json';

type LwmaBlock = { height: number; timestamp: number; bits: number };

describe('BTG Testnet v3 LWMA', () => {
  for (const height of [14345, 14346]) {
    it(`matches the archived Core nBits at height ${height}`, () => {
      const current = vectors.rows.find(row => row.height === height)!;
      const previous = vectors.rows.filter(
        row => row.height < height,
      ) as LwmaBlock[];
      const actual = lwma.calcNextBits(current, previous, {
        enableHeight: 14300,
        equihashForkHeight: 14300,
        testnet: true,
        regtest: false,
        powTargetSpacing: 600,
        averagingWindow: 45,
        adjustWeight: 13772,
        minDenominator: 10,
        solveTimeLimitation: false,
        powLimit:
          '14134776517815698497336078495404605830980533548759267698564454644503805952',
      });
      assert.strictEqual(actual, current.bits);
    });
  }

  it('fails closed when the required contiguous 46-block window is incomplete', () => {
    const current = vectors.rows.find(row => row.height === 14346)!;
    assert.throws(
      () =>
        lwma.calcNextBits(
          current,
          vectors.rows.filter(
            row => row.height !== current.height - 1,
          ) as LwmaBlock[],
          {
            enableHeight: 14300,
            testnet: false,
            regtest: false,
            powTargetSpacing: 600,
            averagingWindow: 45,
            adjustWeight: 13772,
            minDenominator: 10,
            solveTimeLimitation: false,
            powLimit:
              '14134776517815698497336078495404605830980533548759267698564454644503805952',
          },
        ),
      /Block with height/,
    );
  });

  it('matches Core21 Equihash-fork 100x reduction and 45-block hold', () => {
    const prior = forkVectors.rows.find(row => row.height === 536199)!;
    const currentFork = forkVectors.rows.find(row => row.height === 536200)!;
    const coreLimit =
      '0007ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff';
    const config = {
      enableHeight: 1,
      equihashForkHeight: 536200,
      testnet: false,
      regtest: false,
      powTargetSpacing: 600,
      averagingWindow: 45,
      adjustWeight: 13772,
      minDenominator: 10,
      solveTimeLimitation: false,
      powLimit: BigInt(`0x${coreLimit}`).toString(),
    };
    const reduced = lwma.calcNextBits(
      currentFork,
      [prior] as LwmaBlock[],
      config,
    );
    assert.strictEqual(reduced, 0x1d285bed);
    for (const height of [536201, 536244]) {
      const current = forkVectors.rows.find(row => row.height === height)!;
      const previous = forkVectors.rows.filter(
        row => row.height < height,
      ) as LwmaBlock[];
      assert.strictEqual(
        lwma.calcNextBits(current, previous, config),
        0x1d285bed,
      );
    }
    const firstNormal = forkVectors.rows.find(row => row.height === 536245)!;
    const previous = forkVectors.rows.filter(
      row => row.height < firstNormal.height,
    ) as LwmaBlock[];
    assert.strictEqual(
      lwma.calcNextBits(firstNormal, previous, config),
      firstNormal.bits,
    );
  });

  it('selects the legacy LWMA configuration before the Equihash fork', () => {
    const block = Object.assign(new BlockGold(), {
      height: 99,
      timestamp: 2200,
      bits: 0x1d00fffe,
    });
    const previous = [
      { height: 97, timestamp: 1000, bits: 0x1d00ffff },
      { height: 98, timestamp: 1600, bits: 0x1d00ffff },
    ].map(row => Object.assign(new BlockGold(), row));
    const common = {
      enableHeight: 0,
      testnet: false,
      regtest: false,
      powTargetSpacing: 600,
      averagingWindow: 1,
      minDenominator: 10,
      solveTimeLimitation: false,
      powLimit:
        '14134776517815698497336078495404605830980533548759267698564454644503805952',
    };
    const legacy = { ...common, adjustWeight: 600 };
    const postfork = { ...common, adjustWeight: 1200 };
    assert.strictEqual(
      block.checkTargetBits(
        {
          forkHeight: 1,
          equihashForkHeight: 100,
          lwma: postfork,
          lwmaLegacy: legacy,
        },
        previous,
      ),
      true,
    );
    assert.strictEqual(
      block.checkTargetBits(
        { forkHeight: 1, equihashForkHeight: 100, lwma: postfork },
        previous,
      ),
      false,
    );
  });
});
