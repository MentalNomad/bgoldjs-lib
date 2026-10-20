'use strict';
var __createBinding =
  (this && this.__createBinding) ||
  (Object.create
    ? function (o, m, k, k2) {
        if (k2 === undefined) k2 = k;
        var desc = Object.getOwnPropertyDescriptor(m, k);
        if (
          !desc ||
          ('get' in desc ? !m.__esModule : desc.writable || desc.configurable)
        ) {
          desc = {
            enumerable: true,
            get: function () {
              return m[k];
            },
          };
        }
        Object.defineProperty(o, k2, desc);
      }
    : function (o, m, k, k2) {
        if (k2 === undefined) k2 = k;
        o[k2] = m[k];
      });
var __setModuleDefault =
  (this && this.__setModuleDefault) ||
  (Object.create
    ? function (o, v) {
        Object.defineProperty(o, 'default', { enumerable: true, value: v });
      }
    : function (o, v) {
        o['default'] = v;
      });
var __importStar =
  (this && this.__importStar) ||
  function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null)
      for (var k in mod)
        if (k !== 'default' && Object.prototype.hasOwnProperty.call(mod, k))
          __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
  };
Object.defineProperty(exports, '__esModule', { value: true });
exports.Block = exports.BlockGold = void 0;
const bufferutils_js_1 = require('./bufferutils.cjs');
const crypto = __importStar(require('./crypto.cjs'));
const transaction_js_1 = require('./transaction.cjs');
const tools = __importStar(require('uint8array-tools'));
const lwma_js_1 = require('./lwma.cjs');
const equihash_js_1 = require('./equihash.cjs');
/** BTG's 140-byte base header, including height, reserved bytes, 256-bit nonce and solution. */
class BlockGold {
  version = 1;
  prevHash = new Uint8Array(32);
  merkleRoot = new Uint8Array(32);
  height = 0;
  reserved = new Uint8Array(28);
  timestamp = 0;
  bits = 0;
  nonce = new Uint8Array(32);
  solution = new Uint8Array(0);
  transactions;
  static fromHex(hex) {
    if (!/^(?:[0-9a-fA-F]{2})+$/.test(hex))
      throw new Error('Invalid block hex');
    return BlockGold.fromBuffer(tools.fromHex(hex));
  }
  static fromBuffer(data) {
    if (data.length < 140) throw new Error('Buffer too small (< 140 bytes)');
    const r = new bufferutils_js_1.BufferReader(data);
    const b = new BlockGold();
    b.version = r.readInt32();
    b.prevHash = r.readSlice(32);
    b.merkleRoot = r.readSlice(32);
    b.height = r.readUInt32();
    b.reserved = r.readSlice(28);
    b.timestamp = r.readUInt32();
    b.bits = r.readUInt32();
    b.nonce = r.readSlice(32);
    const solutionLength = readCanonicalVarInt(r);
    if (solutionLength > BigInt(data.length - r.offset))
      throw new Error('Truncated Equihash solution');
    b.solution = r.readSlice(solutionLength);
    if (r.offset < data.length) {
      const count = readCanonicalVarInt(r);
      if (count > 1000000n) throw new Error('Unreasonable transaction count');
      b.transactions = [];
      for (let i = 0; i < Number(count); i++) {
        const start = r.offset;
        const tx = transaction_js_1.Transaction.fromBuffer(
          data.subarray(start),
          true,
        );
        const length = tx.byteLength();
        if (length <= 0 || r.offset + length > data.length)
          throw new Error('Truncated transaction');
        const raw = data.subarray(start, start + length);
        if (tools.compare(tx.toBuffer(), raw) !== 0)
          throw new Error('Noncanonical transaction encoding');
        b.transactions.push(tx);
        r.offset += length;
      }
    }
    if (r.offset !== data.length)
      throw new Error('Unexpected trailing block data');
    return b;
  }
  static calculateTarget(bits) {
    const target = (0, lwma_js_1.bitsToTarget)(bits);
    if (target >= 1n << 256n)
      throw new Error('Compact target exceeds 256 bits');
    const out = new Uint8Array(32);
    let n = target;
    for (let i = 31; i >= 0; i--) {
      out[i] = Number(n & 255n);
      n >>= 8n;
    }
    return out;
  }
  static calculateMerkleRoot(transactions, forWitness = false, mutated) {
    if (mutated) mutated.value = false;
    if (!transactions.length)
      throw new TypeError('Cannot compute merkle root for zero transactions');
    if (forWitness) {
      const coinbaseWitness = transactions[0].ins[0]?.witness;
      if (!coinbaseWitness || coinbaseWitness.length !== 1)
        throw new TypeError('Invalid coinbase witness reserved value');
      if (coinbaseWitness[0].length !== 32)
        throw new TypeError('Invalid witness reserved value');
    }
    let level = transactions.map(tx => tx.getHash(forWitness));
    while (level.length > 1) {
      const next = [];
      for (let i = 0; i < level.length; i += 2) {
        const left = level[i];
        const right = level[i + 1] || left;
        if (i + 1 < level.length && tools.compare(left, right) === 0 && mutated)
          mutated.value = true;
        next.push(crypto.hash256(tools.concat([left, right])));
      }
      level = next;
    }
    if (!forWitness) return level[0];
    const reserved = transactions[0].ins[0].witness[0];
    return crypto.hash256(tools.concat([level[0], reserved]));
  }
  toBuffer(headersOnly = false, legacy = false, allowWitness = true) {
    const txs = headersOnly ? undefined : this.transactions;
    const total = this.byteLength(headersOnly, allowWitness, legacy);
    const out = new Uint8Array(total);
    const w = new bufferutils_js_1.BufferWriter(out);
    w.writeInt32(this.version);
    w.writeSlice(this.prevHash);
    w.writeSlice(this.merkleRoot);
    if (legacy) {
      w.writeUInt32(this.timestamp);
      w.writeUInt32(this.bits);
      w.writeSlice(this.nonce.slice(0, 4));
    } else {
      w.writeUInt32(this.height);
      w.writeSlice(this.reserved);
      w.writeUInt32(this.timestamp);
      w.writeUInt32(this.bits);
      w.writeSlice(this.nonce);
      w.writeVarInt(this.solution.length);
      w.writeSlice(this.solution);
    }
    if (txs) {
      w.writeVarInt(txs.length);
      for (const tx of txs) {
        const raw = serializeTransaction(tx, allowWitness);
        w.writeSlice(raw);
      }
    }
    return w.end();
  }
  toHex(headersOnly = false, legacy = false, allowWitness = true) {
    return tools.toHex(this.toBuffer(headersOnly, legacy, allowWitness));
  }
  byteLength(headersOnly = false, allowWitness = true, legacy = false) {
    const headerLength = legacy
      ? 80
      : 140 + varIntSize(this.solution.length) + this.solution.length;
    const txs = headersOnly ? undefined : this.transactions;
    return (
      headerLength +
      (txs
        ? varIntSize(txs.length) +
          txs.reduce((n, tx) => n + tx.byteLength(allowWitness), 0)
        : 0)
    );
  }
  weight() {
    const stripped = this.byteLength(false, false);
    const total = this.byteLength(false, true);
    return stripped * 3 + total;
  }
  getHash(network) {
    return crypto.hash256(
      this.toBuffer(true, this.height < network.forkHeight),
    );
  }
  getId(network) {
    return tools.toHex(
      (0, bufferutils_js_1.reverseBuffer)(this.getHash(network)),
    );
  }
  getUTCDate() {
    return new Date(this.timestamp * 1000);
  }
  getWitnessCommit() {
    // A commitment output still requires a reserved value when its witness
    // stack is absent. Discover the output independently from witness data.
    if (!this.transactions?.[0]) return null;
    const prefix = Uint8Array.from([0x6a, 0x24, 0xaa, 0x21, 0xa9, 0xed]);
    const commits = this.transactions[0].outs
      .filter(
        out =>
          out.script.length >= 38 &&
          tools.compare(out.script.slice(0, 6), prefix) === 0,
      )
      .map(out => out.script.slice(6, 38));
    return commits.at(-1) || null;
  }
  hasWitnessCommit() {
    return this.getWitnessCommit() !== null;
  }
  hasWitness() {
    return (
      this.transactions?.some(tx =>
        tx.ins.some(input => input.witness.length > 0),
      ) || false
    );
  }
  checkTxRoots() {
    if (!this.transactions)
      throw new TypeError('Cannot compute merkle root for zero transactions');
    let actual;
    const mutation = { value: false };
    try {
      actual = BlockGold.calculateMerkleRoot(
        this.transactions,
        false,
        mutation,
      );
    } catch {
      return false;
    }
    if (mutation.value || tools.compare(this.merkleRoot, actual) !== 0)
      return false;
    if (this.hasWitness() && !this.hasWitnessCommit()) return false;
    const witnessCommit = this.getWitnessCommit();
    if (!witnessCommit) return !this.hasWitness();
    const witnessMutation = { value: false };
    try {
      return (
        tools.compare(
          witnessCommit,
          BlockGold.calculateMerkleRoot(
            this.transactions,
            true,
            witnessMutation,
          ),
        ) === 0 && !witnessMutation.value
      );
    } catch {
      return false;
    }
  }
  checkProofOfWork(validateSolution, network) {
    if (!Number.isSafeInteger(network.forkHeight))
      throw new Error('Invalid BTG fork height');
    const hash = (0, bufferutils_js_1.reverseBuffer)(this.getHash(network));
    const targetValue = (0, lwma_js_1.bitsToTarget)(this.bits);
    const target = BlockGold.calculateTarget(this.bits);
    const limitText =
      this.height >= network.forkHeight
        ? network.powLimit
        : network.powLimitLegacy;
    if (
      typeof limitText !== 'string' ||
      !/^0x[0-9a-fA-F]{1,64}$/.test(limitText)
    )
      throw new Error('Missing or invalid BTG proof-of-work limit');
    const limit = BigInt(limitText);
    if (limit <= 0n || limit >= 1n << 256n || targetValue > limit) return false;
    if (tools.compare(hash, target) > 0) return false;
    if (this.height < network.forkHeight || !validateSolution) return true;
    const params =
      network.equihashForkHeight !== undefined &&
      this.height < network.equihashForkHeight
        ? network.equihashLegacy
        : network.equihash;
    if (!params)
      throw new Error(
        'No Equihash parameters configured for this BTG network and height',
      );
    return (0, equihash_js_1.verifyEquihash)(
      this.toBuffer(true).slice(0, 140),
      this.solution,
      params,
    );
  }
  checkTargetBits(network, previousBlocks) {
    const config =
      network.equihashForkHeight !== undefined &&
      this.height < network.equihashForkHeight
        ? (network.lwmaLegacy ?? network.lwma)
        : network.lwma;
    if (!config || this.height < config.enableHeight) return true;
    return (
      this.bits === (0, lwma_js_1.calcNextBits)(this, previousBlocks, config)
    );
  }
}
exports.BlockGold = BlockGold;
exports.Block = BlockGold;
function varIntSize(n) {
  return n < 0xfd ? 1 : n <= 0xffff ? 3 : n <= 0xffffffff ? 5 : 9;
}
function readCanonicalVarInt(reader) {
  const start = reader.offset;
  const value = reader.readVarInt();
  const size = varIntSize(
    Number(value <= 0xffffffffffffffffn ? value : 0xffffffffffffffffn),
  );
  if (reader.offset - start !== size)
    throw new Error('Noncanonical CompactSize integer');
  return value;
}
function serializeTransaction(tx, allowWitness) {
  if (allowWitness) return tx.toBuffer();
  const out = new Uint8Array(tx.byteLength(false));
  const writer = new bufferutils_js_1.BufferWriter(out);
  writer.writeUInt32(tx.version);
  writer.writeVarInt(tx.ins.length);
  for (const input of tx.ins) {
    writer.writeSlice(input.hash);
    writer.writeUInt32(input.index);
    writer.writeVarSlice(input.script);
    writer.writeUInt32(input.sequence);
  }
  writer.writeVarInt(tx.outs.length);
  for (const output of tx.outs) {
    writer.writeUInt64(output.value);
    writer.writeVarSlice(output.script);
  }
  writer.writeUInt32(tx.locktime);
  return writer.end();
}
