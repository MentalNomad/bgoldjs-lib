import { defaultNetwork as BITCOIN_NETWORK } from '../networks.js';
import * as bscript from '../script.js';
import * as scriptNumber from '../script_number.js';
import { stacksEqual } from '../types.js';
import { Payment, PaymentOpts, Stack } from './index.js';
import { p2ms } from './p2ms.js';
import * as lazy from './lazy.js';

const OPS = bscript.OPS;
const UINT32_MAX = 0xffffffff;

function decodeLocktime(chunk: Stack[number]): number {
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

function validateLocktime(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > UINT32_MAX)
    throw new TypeError('locktime must be an unsigned 32-bit integer');
}

function encodeLocktime(value: number): number | Uint8Array {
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
export function p2cltvms(a: Payment, opts?: PaymentOpts): Payment {
  if (
    !a.input &&
    !a.output &&
    !(a.pubkeys && a.m !== undefined) &&
    !a.signatures
  )
    throw new TypeError('Not enough data');

  opts = Object.assign({ validate: true }, opts || {});
  if (a.locktime !== undefined) validateLocktime(a.locktime);

  let parsedLocktime: number | undefined;
  let innerOutput: Uint8Array | undefined;
  if (a.output) {
    const chunks = bscript.decompile(a.output) as Stack | null;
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
    ] as Stack);
    if (
      a.output.length < canonicalPrefix.length ||
      !stacksEqual(
        [a.output.subarray(0, canonicalPrefix.length)],
        [canonicalPrefix],
      )
    ) {
      throw new TypeError('CLTV prefix is not canonically encoded');
    }
    if (a.locktime !== undefined && a.locktime !== parsedLocktime)
      throw new TypeError('locktime mismatch');
    innerOutput = bscript.compile(chunks.slice(3) as Stack);
  }

  const locktime = a.locktime ?? parsedLocktime;
  const network = a.network || BITCOIN_NETWORK;
  const multisigArgs = Object.assign({}, a, { network });
  delete multisigArgs.locktime;
  if (innerOutput) multisigArgs.output = innerOutput;
  else delete multisigArgs.output;
  const multisig = p2ms(multisigArgs, opts);
  const o: Payment = { network };
  const outputLocktime = locktime ?? 0;

  lazy.prop(o, 'output', () => {
    if (!multisig.output) return;
    return bscript.compile(
      [
        encodeLocktime(outputLocktime),
        OPS.OP_CHECKLOCKTIMEVERIFY,
        OPS.OP_DROP,
      ].concat(bscript.decompile(multisig.output) as Stack) as Stack,
    );
  });
  for (const property of [
    'input',
    'witness',
    'm',
    'n',
    'pubkeys',
    'signatures',
  ] as const) {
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
