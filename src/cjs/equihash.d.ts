export interface EquihashParameters {
    n: number;
    k: number;
    person: 'ZcashPoW' | 'BgoldPoW';
}
export declare function verifyEquihash(header: Uint8Array, solution: Uint8Array, params: EquihashParameters): boolean;
