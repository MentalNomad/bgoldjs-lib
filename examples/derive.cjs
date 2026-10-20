// Public deterministic seed for documentation only. Never fund derived addresses.
const assert = require('node:assert/strict');
const sdk = require('bgoldjs-lib');
const ecc = require('tiny-secp256k1');
const { BIP32Factory } = require('bip32');
const bip32 = BIP32Factory(ecc);
const network = sdk.networks.bitcoingold;
const seed = Uint8Array.from({ length: 32 }, (_, i) => i);
const path = "m/84'/156'/0'/0/0";
const account = bip32.fromSeed(seed, network).derivePath("m/84'/156'/0'");
const child = account.derive(0).derive(0);
const watchOnly = bip32.fromBase58(account.neutered().toBase58(), network).derive(0).derive(0);
assert.deepEqual(child.publicKey, watchOnly.publicKey);
const address = sdk.payments.p2wpkh({ pubkey: child.publicKey, network }).address;
assert.ok(address.startsWith('btg1q'));
console.log(JSON.stringify({ path, address, accountXpub: account.neutered().toBase58() }, null, 2));
