// Build-time bridge for tiny-secp256k1's published WASM/browser entry.
// Uses its original WASM bytes and original randomness/error imports unchanged.
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

async function build(outdir) {
  const wasm = {
    name: 'tiny-secp256k1-browser-wasm',
    setup(builder) {
      builder.onLoad({ filter: /secp256k1\.wasm$/ }, async args => {
        const bytes = fs.readFileSync(args.path);
        const mod = new WebAssembly.Module(bytes);
        const exports = WebAssembly.Module.exports(mod)
          .map(item => {
            if (!/^[A-Za-z_$][\w$]*$/.test(item.name))
              throw new Error('Unexpected WASM export name');
            return `export const ${item.name} = instance.exports[${JSON.stringify(item.name)}];`;
          })
          .join('\n');
        return {
          loader: 'js',
          resolveDir: path.dirname(args.path),
          contents: `
        import * as rand from './rand.browser.js';
        import * as validateError from './validate_error.js';
        const binary = Uint8Array.from(atob('${bytes.toString('base64')}'), c => c.charCodeAt(0));
        const instance = new WebAssembly.Instance(new WebAssembly.Module(binary), {
          './rand.js': rand, './validate_error.js': validateError,
        });
        ${exports}`,
        };
      });
    },
  };
  fs.mkdirSync(outdir, { recursive: true });
  await esbuild.build({
    entryPoints: [path.join(__dirname, 'browser.mjs')],
    outdir,
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    plugins: [wasm],
  });
  fs.writeFileSync(
    path.join(outdir, 'index.html'),
    '<!doctype html><meta charset="utf-8"><title>BTG SDK browser smoke</title><script type="module" src="browser.js"></script><p>Results are in the developer console.</p>',
  );
}
module.exports = { build };
if (require.main === module)
  build(path.resolve(process.argv[2] || 'browser-dist')).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
