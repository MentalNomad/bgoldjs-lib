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
exports.p2cltvms = p2cltvms;
const networks_js_1 = require('../networks.cjs');
const bscript = __importStar(require('../script.cjs'));
const scriptNumber = __importStar(require('../script_number.cjs'));
const types_js_1 = require('../types.cjs');
const p2ms_js_1 = require('./p2ms.cjs');
const lazy = __importStar(require('./lazy.cjs'));
const OPS = bscript.OPS;
const UINT32_MAX = 0xffffffff;
function decodeLocktime(chunk) {
  if (typeof chunk === 'number') {
    if (chunk === OPS.OP_0) return 0;
    if (chunk >= OPS.OP_1 && chunk <= OPS.OP_16) return chunk - OPS.OP_1 + 1;
    throw new TypeError(
      'CLTV locktime must be a minimally encoded script number',
    );
  }
  const value = scriptNumber.decode(chunk, 5, true);
  if (!Number.isInteger(value) || value < 0 || value > UINT32_MAX)
    throw new TypeError('CLTV locktime must be an unsigned 32-bit integer');
  return value;
}
function validateLocktime(value) {
  if (!Number.isInteger(value) || value < 0 || value > UINT32_MAX)
    throw new TypeError('locktime must be an unsigned 32-bit integer');
}
function encodeLocktime(value) {
  if (value === 0) return OPS.OP_0;
  if (value <= 16) return OPS.OP_1 + value - 1;
  return scriptNumber.encode(value);
}
/** Create or parse a CLTV-prefixed multisig payment.
 *
 * The output is `locktime OP_CHECKLOCKTIMEVERIFY OP_DROP <p2ms script>`.
 * When parsing, the CLTV number must be minimally encoded and any supplied
 * `locktime` must exactly match it.
 */
function p2cltvms(a, opts) {
  if (
    !a.input &&
    !a.output &&
    !(a.pubkeys && a.m !== undefined) &&
    !a.signatures
  )
    throw new TypeError('Not enough data');
  opts = Object.assign({ validate: true }, opts || {});
  if (a.locktime !== undefined) validateLocktime(a.locktime);
  let parsedLocktime;
  let innerOutput;
  if (a.output) {
    const chunks = bscript.decompile(a.output);
    if (
      !chunks ||
      chunks.length < 6 ||
      chunks[1] !== OPS.OP_CHECKLOCKTIMEVERIFY ||
      chunks[2] !== OPS.OP_DROP
    ) {
      throw new TypeError('Output is not p2cltvms');
    }
    parsedLocktime = decodeLocktime(chunks[0]);
    const canonicalPrefix = bscript.compile([
      chunks[0],
      OPS.OP_CHECKLOCKTIMEVERIFY,
      OPS.OP_DROP,
    ]);
    if (
      a.output.length < canonicalPrefix.length ||
      !(0, types_js_1.stacksEqual)(
        [a.output.subarray(0, canonicalPrefix.length)],
        [canonicalPrefix],
      )
    ) {
      throw new TypeError('CLTV prefix is not canonically encoded');
    }
    if (a.locktime !== undefined && a.locktime !== parsedLocktime)
      throw new TypeError('locktime mismatch');
    innerOutput = bscript.compile(chunks.slice(3));
  }
  const locktime = a.locktime ?? parsedLocktime;
  const network = a.network || networks_js_1.defaultNetwork;
  const multisigArgs = Object.assign({}, a, { network });
  delete multisigArgs.locktime;
  if (innerOutput) multisigArgs.output = innerOutput;
  else delete multisigArgs.output;
  const multisig = (0, p2ms_js_1.p2ms)(multisigArgs, opts);
  const o = { network };
  const outputLocktime = locktime ?? 0;
  lazy.prop(o, 'output', () => {
    if (!multisig.output) return;
    return bscript.compile(
      [
        encodeLocktime(outputLocktime),
        OPS.OP_CHECKLOCKTIMEVERIFY,
        OPS.OP_DROP,
      ].concat(bscript.decompile(multisig.output)),
    );
  });
  for (const property of [
    'input',
    'witness',
    'm',
    'n',
    'pubkeys',
    'signatures',
  ]) {
    lazy.prop(o, property, () => multisig[property]);
  }
  o.locktime = locktime ?? (a.output || a.pubkeys ? outputLocktime : undefined);
  lazy.prop(o, 'name', () =>
    multisig.m && multisig.n
      ? `p2cltvms(${o.locktime ?? outputLocktime}, ${multisig.m} of ${multisig.n})`
      : undefined,
  );
  return Object.assign(o, a, { network, locktime: o.locktime });
}
