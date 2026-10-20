import * as assert from 'assert';
import { describe, it } from 'mocha';
import { lwma } from 'bitcoinjs-lib';
import vectors from './fixtures/btg-lwma-context.json';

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
        lwma.calcNextBits(current, vectors.rows.slice(1, -1) as LwmaBlock[], {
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
        }),
      /Block with height/,
    );
  });
});
