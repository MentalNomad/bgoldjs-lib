import { Transaction } from './transaction.js';
import { type LwmaConfig, type LwmaBlock } from './lwma.js';
import { type EquihashParameters } from './equihash.js';
export interface BlockGoldNetwork {
    forkHeight: number;
    /** BTG Core's post-BTG-fork proof-of-work limit, as a 0x-prefixed uint256. */
    powLimit: string;
    /** BTG Core's pre-BTG-fork proof-of-work limit, as a 0x-prefixed uint256. */
    powLimitLegacy: string;
    equihashForkHeight?: number;
    equihash?: EquihashParameters;
    equihashLegacy?: EquihashParameters;
    lwma?: LwmaConfig;
    lwmaLegacy?: LwmaConfig;
}
/** BTG's 140-byte base header, including height, reserved bytes, 256-bit nonce and solution. */
export declare class BlockGold implements LwmaBlock {
    version: number;
    prevHash: Uint8Array;
    merkleRoot: Uint8Array;
    height: number;
    reserved: Uint8Array;
    timestamp: number;
    bits: number;
    nonce: Uint8Array;
    solution: Uint8Array;
    transactions?: Transaction[];
    static fromHex(hex: string): BlockGold;
    static fromBuffer(data: Uint8Array): BlockGold;
    static calculateTarget(bits: number): Uint8Array;
    static calculateMerkleRoot(transactions: Transaction[], forWitness?: boolean, mutated?: {
        value: boolean;
    }): Uint8Array;
    toBuffer(headersOnly?: boolean, legacy?: boolean, allowWitness?: boolean): Uint8Array;
    toHex(headersOnly?: boolean, legacy?: boolean, allowWitness?: boolean): string;
    byteLength(headersOnly?: boolean, allowWitness?: boolean, legacy?: boolean): number;
    weight(): number;
    getHash(network: BlockGoldNetwork): Uint8Array;
    getId(network: BlockGoldNetwork): string;
    getUTCDate(): Date;
    getWitnessCommit(): Uint8Array | null;
    hasWitnessCommit(): boolean;
    hasWitness(): boolean;
    checkTxRoots(): boolean;
    checkProofOfWork(validateSolution: boolean, network: BlockGoldNetwork): boolean;
    checkTargetBits(network: BlockGoldNetwork, previousBlocks: BlockGold[]): boolean;
}
export { BlockGold as Block };
