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
export declare function calcNextBits(current: LwmaBlock, previous: LwmaBlock[], config: LwmaConfig): number;
export declare function bitsToTarget(bits: number): bigint;
export declare function targetToBits(target: bigint): number;
