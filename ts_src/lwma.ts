/** BTG's Linear Weighted Moving Average difficulty calculation. */
export interface LwmaConfig {
  enableHeight: number;
  /** BTG Equihash consensus fork height; applies the historic 100x reduction and hold. */
  equihashForkHeight?: number;
  testnet: boolean;
  regtest: boolean;
  powTargetSpacing: number;
  averagingWindow: number;
  adjustWeight: number;
  minDenominator: number;
  solveTimeLimitation: boolean;
  powLimit: string;
}

export interface LwmaBlock {
  height: number;
  timestamp: number;
  bits: number;
}

export function calcNextBits(
  current: LwmaBlock,
  previous: LwmaBlock[],
  config: LwmaConfig,
): number {
  const { averagingWindow: n } = config;
  if (!Number.isSafeInteger(current.height) || n < 1)
    throw new Error('Invalid LWMA height or averaging window');
  const byHeight = new Map(previous.map(block => [block.height, block]));
  if (
    config.equihashForkHeight !== undefined &&
    current.height >= config.equihashForkHeight &&
    current.height < config.equihashForkHeight + n
  ) {
    const last = byHeight.get(current.height - 1);
    if (!last)
      throw new Error(
        `Block with height ${current.height - 1} is missing, cannot calculate next target`,
      );
    if (current.height !== config.equihashForkHeight) return last.bits;
    const reduced = bitsToTarget(last.bits) * 100n;
    const limit = BigInt(config.powLimit);
    return targetToBits(reduced >= limit ? limit : reduced);
  }
  if (previous.length <= n)
    throw new Error(
      `LWMA needs the last ${n + 1} blocks to determine the next target`,
    );
  for (let h = current.height - n - 1; h < current.height; h++)
    if (!byHeight.has(h))
      throw new Error(
        `Block with height ${h} is missing, cannot calculate next target`,
      );
  let prev = byHeight.get(current.height - 1)!;
  if (config.regtest) return prev.bits;
  const limit = BigInt(config.powLimit);
  if (
    config.testnet &&
    current.timestamp > prev.timestamp + config.powTargetSpacing * 2
  )
    return targetToBits(limit);
  let total = 0n;
  let elapsed = 0;
  const cap = 6 * config.powTargetSpacing;
  const divisor = BigInt(config.adjustWeight * n * n);
  for (let j = 1, h = current.height - n; h < current.height; h++, j++) {
    const block = byHeight.get(h)!;
    prev = byHeight.get(h - 1)!;
    let solve = block.timestamp - prev.timestamp;
    if (config.solveTimeLimitation && solve > cap) solve = cap;
    elapsed += solve * j;
    total += bitsToTarget(block.bits) / divisor;
  }
  elapsed = Math.max(
    elapsed,
    Math.trunc((n * config.adjustWeight) / config.minDenominator),
  );
  const result = total * BigInt(elapsed);
  return targetToBits(result >= limit ? limit : result);
}

export function bitsToTarget(bits: number): bigint {
  if (!Number.isInteger(bits) || bits < 0 || bits > 0xffffffff)
    throw new Error('Invalid compact target');
  const size = bits >>> 24;
  const word = bits & 0x007fffff;
  if (
    (bits & 0x00800000) !== 0 ||
    word === 0 ||
    size > 34 ||
    (word > 0xff && size > 33) ||
    (word > 0xffff && size > 32)
  )
    throw new Error('Invalid compact target');
  const target =
    size <= 3
      ? BigInt(word >>> (8 * (3 - size)))
      : BigInt(word) << BigInt(8 * (size - 3));
  if (target === 0n || targetToBits(target) !== bits)
    throw new Error('Noncanonical compact target');
  return target;
}

export function targetToBits(target: bigint): number {
  if (target <= 0n) throw new Error('Target must be positive');
  let size = Math.ceil(target.toString(2).length / 8);
  let compact =
    size <= 3
      ? Number(target << BigInt(8 * (3 - size)))
      : Number(target >> BigInt(8 * (size - 3)));
  if (compact & 0x00800000) {
    compact >>>= 8;
    size++;
  }
  return ((size << 24) | compact) >>> 0;
}
