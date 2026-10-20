'use strict';
Object.defineProperty(exports, '__esModule', { value: true });
exports.defaultNetwork =
  exports.bitcoingoldregtest =
  exports.bitcoingoldtestnet =
  exports.bitcoingold =
  exports.testnet =
  exports.regtest =
  exports.bitcoin =
    void 0;
const BTG_POW_LIMIT =
  '0x0007ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff';
const BTG_POW_LIMIT_LEGACY =
  '0x00000000ffffffffffffffffffffffffffffffffffffffffffffffffffffffff';
function lwmaConfig(
  network,
  enableHeight,
  equihashForkHeight,
  adjustWeight,
  minDenominator,
  solveTimeLimitation,
  powLimit,
) {
  return {
    enableHeight,
    equihashForkHeight,
    testnet: network === 'test',
    regtest: network === 'regtest',
    powTargetSpacing: 600,
    averagingWindow: 45,
    adjustWeight,
    minDenominator,
    solveTimeLimitation,
    powLimit,
  };
}
/** Bitcoin network compatibility parameters. These do not activate BTG ForkID. */
exports.bitcoin = {
  /**
   * The message prefix used for signing Bitcoin messages.
   */
  messagePrefix: '\x18Bitcoin Signed Message:\n',
  /**
   * The Bech32 prefix used for Bitcoin addresses.
   */
  bech32: 'bc',
  /**
   * The BIP32 key prefixes for Bitcoin.
   */
  bip32: {
    /**
     * The public key prefix for BIP32 extended public keys.
     */
    public: 0x0488b21e,
    /**
     * The private key prefix for BIP32 extended private keys.
     */
    private: 0x0488ade4,
  },
  /**
   * The prefix for Bitcoin public key hashes.
   */
  pubKeyHash: 0x00,
  /**
   * The prefix for Bitcoin script hashes.
   */
  scriptHash: 0x05,
  /**
   * The prefix for Bitcoin Wallet Import Format (WIF) private keys.
   */
  wif: 0x80,
};
/** Bitcoin regtest compatibility parameters. */
exports.regtest = {
  messagePrefix: '\x18Bitcoin Signed Message:\n',
  bech32: 'bcrt',
  bip32: {
    public: 0x043587cf,
    private: 0x04358394,
  },
  pubKeyHash: 0x6f,
  scriptHash: 0xc4,
  wif: 0xef,
};
/** Bitcoin testnet compatibility parameters. */
exports.testnet = {
  messagePrefix: '\x18Bitcoin Signed Message:\n',
  bech32: 'tb',
  bip32: {
    public: 0x043587cf,
    private: 0x04358394,
  },
  pubKeyHash: 0x6f,
  scriptHash: 0xc4,
  wif: 0xef,
};
/** Bitcoin Gold mainnet. BTG ECDSA signatures require FORKID 79. */
exports.bitcoingold = {
  messagePrefix: '\x1dBitcoin Gold Signed Message:\n',
  bech32: 'btg',
  bip32: {
    public: 0x0488b21e,
    private: 0x0488ade4,
  },
  pubKeyHash: 0x26,
  scriptHash: 0x17,
  wif: 0x80,
  forkId: 0x4f,
  forkHeight: 491407,
  powLimit: BTG_POW_LIMIT,
  powLimitLegacy: BTG_POW_LIMIT_LEGACY,
  equihashForkHeight: 536200,
  equihashLegacy: { n: 200, k: 9, person: 'ZcashPoW' },
  equihash: { n: 144, k: 5, person: 'BgoldPoW' },
  lwma: lwmaConfig('main', 536200, 536200, 13772, 10, true, BTG_POW_LIMIT),
};
/** Bitcoin Gold Testnetv3. BTG ECDSA signatures require FORKID 79. */
exports.bitcoingoldtestnet = {
  messagePrefix: '\x1dBitcoin Gold Signed Message:\n',
  bech32: 'tbtg',
  bip32: {
    public: 0x043587cf,
    private: 0x04358394,
  },
  pubKeyHash: 0x6f,
  scriptHash: 0xc4,
  wif: 0xef,
  forkId: 0x4f,
  forkHeight: 1,
  powLimit: BTG_POW_LIMIT,
  powLimitLegacy: BTG_POW_LIMIT_LEGACY,
  equihashForkHeight: 14300,
  equihashLegacy: { n: 200, k: 9, person: 'ZcashPoW' },
  equihash: { n: 144, k: 5, person: 'BgoldPoW' },
  lwma: lwmaConfig('test', 81, 14300, 13772, 10, false, BTG_POW_LIMIT),
  lwmaLegacy: lwmaConfig('test', 81, 14300, 13632, 3, false, BTG_POW_LIMIT),
};
/** Bitcoin Gold regtest. Uses the BTG-specific `btgrt` witness HRP. */
exports.bitcoingoldregtest = {
  messagePrefix: '\x1dBitcoin Gold Signed Message:\n',
  bech32: 'btgrt',
  bip32: {
    public: 0x043587cf,
    private: 0x04358394,
  },
  pubKeyHash: 0x6f,
  scriptHash: 0xc4,
  wif: 0xef,
  forkId: 0x4f,
  forkHeight: 2000,
  powLimit:
    '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
  powLimitLegacy:
    '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
  equihashForkHeight: 2001,
  equihashLegacy: { n: 48, k: 5, person: 'ZcashPoW' },
  equihash: { n: 96, k: 5, person: 'BgoldPoW' },
  lwma: lwmaConfig(
    'regtest',
    0,
    2001,
    13772,
    10,
    true,
    '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
  ),
};
/** Public payment, address, and PSBT APIs use BTG mainnet by default. */
exports.defaultNetwork = exports.bitcoingold;
