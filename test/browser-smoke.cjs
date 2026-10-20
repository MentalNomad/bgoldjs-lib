const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright-core');
const consumer = path.resolve(process.argv[2]);
const outdir = path.join(consumer, 'browser-dist');
async function main() {
  await require(
    path.join(consumer, 'node_modules/bgoldjs-lib/examples/build-browser.cjs'),
  ).build(outdir);
  const server = http.createServer((req, res) => {
    const name =
      req.url === '/browser.js'
        ? 'browser.js'
        : req.url === '/'
          ? 'index.html'
          : null;
    if (!name) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.setHeader(
      'Content-Type',
      name.endsWith('.js') ? 'text/javascript' : 'text/html',
    );
    res.end(fs.readFileSync(path.join(outdir, name)));
  });
  let browser;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    browser = await chromium.launch({
      executablePath:
        process.env.BGOLD_CHROME ||
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
      headless: true,
    });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(
      () => globalThis.BGOLD_BROWSER_RESULT?.ok,
      null,
      { timeout: 20000 },
    );
    const result = await page.evaluate(() => globalThis.BGOLD_BROWSER_RESULT);
    for (const [height, name] of [
      [6048, 'testnet-v3-height-6048.hex'],
      [14300, 'testnet-v3-height-14300.hex'],
    ]) {
      const hex = fs
        .readFileSync(
          path.join(__dirname, 'fixtures/btg-headers', name),
          'utf8',
        )
        .trim();
      const valid = await page.evaluate(
        ({ hex }) => {
          const sdk = globalThis.BGOLD_BROWSER_SDK;
          return sdk.BlockGold.fromHex(hex).checkProofOfWork(
            true,
            sdk.networks.bitcoingoldtestnet,
          );
        },
        { hex },
      );
      if (!valid) throw new Error(`Browser proof failed: ${height}`);
    }
    if (errors.length) throw new Error(errors.join('\n'));
    const output = {
      ...result,
      browser: browser.version(),
      authenticProofEras: [200, 144],
      errors,
    };
    fs.writeFileSync(
      path.join(consumer, 'browser-result.json'),
      JSON.stringify(output, null, 2) + '\n',
    );
    console.log(JSON.stringify(output, null, 2));
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
