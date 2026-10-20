# Browser example

The SDK has an ESM entry point using Uint8Array and bigint. The example below
bundles a clean installed package with its separately installed ECC/key tools.
It needs WebAssembly, BigInt, ES2022 modules and WebCrypto getRandomValues in a
secure browser context (HTTPS or loopback). It does not require a Buffer global.
The observed browser/version is recorded in the candidate qualification report.

In the clean consumer directory used by the README:

```sh
npm install esbuild@0.28.2
node node_modules/bgoldjs-lib/examples/build-browser.cjs browser-dist
```

Serve browser-dist through a loopback HTTP development server and open its
index.html. The console prints the deterministic multisig transaction ID, fee
and coin156 address. The example generates an ephemeral random key solely to
exercise a secure RNG/WIF round trip; it never prints its private key or WIF.
All signing and HD examples otherwise use explicitly public test material.

tiny-secp256k1 2.2.4 publishes a WASM browser entry. The supplied esbuild plugin
embeds those original bytes and connects its original rand.browser.js and
validate_error.js imports. This small build adapter is necessary for this
bundler's WASM import handling; it adds no cryptographic algorithm or randomness
fallback. Other bundlers must support the dependency's WASM/browser imports
themselves. These browser prerequisites are part of the supported setup.

For maintainers, test/browser-smoke.cjs accepts an absolute clean consumer path.
It builds the example from that consumer's installed package, launches headless
Chrome through playwright-core, serves only the two generated files on a
temporary loopback port, and also verifies independently sourced headers from
both public BTG Equihash eras. BGOLD_CHROME selects the browser executable.
The temporary server and browser are closed after the check.
