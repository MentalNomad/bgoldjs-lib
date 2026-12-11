const assert = require('node:assert/strict');

// Mining through BTG activation in one request can exceed the RPC timeout.
// Call only after checking that the node is a disconnected local regtest.
module.exports = async function mineRegtestBlocks(rpc, count, address) {
  while (count > 0) {
    const batch = Math.min(count, 100);
    const hashes = await rpc('generatetoaddress', batch, address);
    assert.equal(hashes.length, batch, 'Core did not mine the requested block count');
    count -= batch;
  }
};
