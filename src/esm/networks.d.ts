/**
 * This module defines the network configurations supported by the library.
 *
 * Additional information on address prefixes can be found here:
 * - https://en.bitcoin.it/wiki/List_of_address_prefixes
 *
 * @packageDocumentation
 */
export interface Network {
    messagePrefix: string;
    bech32: string;
    bip32: Bip32;
    pubKeyHash: number;
    scriptHash: number;
    wif: number;
    /** BTG signature fork id. Set only on Bitcoin Gold networks. */
    forkId?: number;
    /** BTG activation height required for BlockGold hashing and PoW checks. */
    forkHeight?: number;
    /** Core's post-BTG-fork proof-of-work limit as a 0x-prefixed uint256. */
    powLimit?: string;
    /** Core's pre-BTG-fork proof-of-work limit as a 0x-prefixed uint256. */
    powLimitLegacy?: string;
    /** Equihash-era transition height, when configured for this chain. */
    equihashForkHeight?: number;
    equihash?: BTGEquihashParameters;
    equihashLegacy?: BTGEquihashParameters;
    lwma?: BTGLwmaConfig;
    /** Testnet uses different LWMA constants before the Equihash transition. */
    lwmaLegacy?: BTGLwmaConfig;
}
interface Bip32 {
    public: number;
    private: number;
}
export interface BTGEquihashParameters {
    n: number;
    k: number;
    person: 'ZcashPoW' | 'BgoldPoW';
}
export interface BTGLwmaConfig {
    enableHeight: number;
    /** BTG's PoW transition also triggers the historical 100x target reduction. */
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
/** Bitcoin Gold network settings mirror the pinned Core 21 chain parameters. */
export interface BTGNetwork extends Network {
    forkId: 0x4f;
    forkHeight: number;
    powLimit: string;
    powLimitLegacy: string;
    equihashForkHeight: number;
    equihash: BTGEquihashParameters;
    equihashLegacy: BTGEquihashParameters;
    lwma: BTGLwmaConfig;
    lwmaLegacy?: BTGLwmaConfig;
}
/** Bitcoin network compatibility parameters. These do not activate BTG ForkID. */
export declare const bitcoin: Network;
/** Bitcoin regtest compatibility parameters. */
export declare const regtest: Network;
/** Bitcoin testnet compatibility parameters. */
export declare const testnet: Network;
/** Bitcoin Gold mainnet. BTG ECDSA signatures require FORKID 79. */
export declare const bitcoingold: BTGNetwork;
/** Bitcoin Gold Testnetv3. BTG ECDSA signatures require FORKID 79. */
export declare const bitcoingoldtestnet: BTGNetwork;
/** Bitcoin Gold regtest. Uses the BTG-specific `btgrt` witness HRP. */
export declare const bitcoingoldregtest: BTGNetwork;
/** Public payment, address, and PSBT APIs use BTG mainnet by default. */
export declare const defaultNetwork: BTGNetwork;
export {};
