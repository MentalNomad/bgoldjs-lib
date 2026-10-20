import { Payment, PaymentOpts } from './index.js';
/** Create or parse a CLTV-prefixed multisig payment.
 *
 * The output is `locktime OP_CHECKLOCKTIMEVERIFY OP_DROP <p2ms script>`.
 * When parsing, the CLTV number must be minimally encoded and any supplied
 * `locktime` must exactly match it.
 */
export declare function p2cltvms(a: Payment, opts?: PaymentOpts): Payment;
