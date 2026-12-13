import { pool } from '../db.js';
import {
  retrievePayment,
  isPaidStatus,
  getCurrency,
  isPayhereConfigured,
  isSandbox,
} from '../services/payhereService.js';

/**
 * Settles PayHere orders that were really paid but never got confirmed.
 *
 * An order is normally settled by one of two paths: PayHere's server-to-server IPN,
 * or confirmPayhereOrder when the customer's browser returns from the gateway. If both
 * fail - the notify URL is unreachable (tunnel down), or the customer closes the tab -
 * the payments row is left at 'pending' forever, and the farm manager sees "Payment is
 * being confirmed with the gateway..." on an order the customer has actually paid for.
 * Nothing re-checks those afterwards, which is what this script is for.
 *
 * PayHere's Payment Retrieval API is the source of truth: an order is only ever
 * marked paid here when PayHere itself reports status_code 2. Nothing is invented
 * locally, so a genuinely unpaid order cannot be settled by running this.
 *
 * Usage:
 *   node scripts/reconcile_payhere_payments.js            # report only, changes nothing
 *   node scripts/reconcile_payhere_payments.js --apply    # settle the confirmed ones
 *   node scripts/reconcile_payhere_payments.js --apply --order ORD-MDC57NCBC
 */

const APPLY = process.argv.includes('--apply');
const orderFlagIndex = process.argv.indexOf('--order');
const ONLY_ORDER = orderFlagIndex !== -1 ? process.argv[orderFlagIndex + 1] : null;

/** Mirrors markOrderPaid in marketplaceController.js - same two writes, same guard. */
const settle = async (orderId, { amount, currency, method, raw }) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const paymentRes = await client.query(
      `UPDATE payments
       SET status = 'paid', amount = $2, currency = $3, payment_method = $4,
           paid_at = NOW(), raw_payload = $5
       WHERE order_id = $1 AND status <> 'paid'
       RETURNING id`,
      [orderId, amount, currency, method || 'PayHere', JSON.stringify(raw || {})]
    );

    if (paymentRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return false;
    }

    await client.query(`UPDATE orders SET payment_status = 'authorized' WHERE id = $1`, [orderId]);
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

const run = async () => {
  if (!isPayhereConfigured()) {
    console.error('PAYHERE_MERCHANT_ID / PAYHERE_MERCHANT_SECRET are not set. Nothing to do.');
    process.exitCode = 1;
    return;
  }

  console.log(`Mode: ${isSandbox() ? 'sandbox' : 'LIVE'} | ${APPLY ? 'APPLY' : 'dry run (no changes)'}`);

  const { rows } = await pool.query(
    `SELECT o.id, o.order_number, o.status, o.payment_status, o.total_amount,
            pm.id AS payment_id, pm.amount AS pending_amount
       FROM orders o
       JOIN payments pm ON pm.order_id = o.id
      WHERE pm.provider = 'PayHere'
        AND pm.status = 'pending'
        AND o.status <> 'cancelled'
        AND ($1::text IS NULL OR o.order_number = $1::text)
      ORDER BY o.created_at`,
    [ONLY_ORDER]
  );

  if (rows.length === 0) {
    console.log('No unconfirmed PayHere payments found.');
    return;
  }

  console.log(`Found ${rows.length} unconfirmed PayHere payment(s).\n`);

  let settled = 0;
  let stillUnpaid = 0;
  let unverifiable = 0;

  for (const order of rows) {
    const label = `${order.order_number} (Rs. ${Number(order.pending_amount || 0).toFixed(2)})`;
    const payment = await retrievePayment(order.order_number);

    if (!payment) {
      // retrievePayment already logs the reason, e.g. "Access denied for the domain".
      console.log(`  ?  ${label} - PayHere could not be asked, or has no record of it. Left alone.`);
      unverifiable += 1;
      continue;
    }

    if (!isPaidStatus(payment.status_code)) {
      console.log(`  x  ${label} - PayHere reports status_code ${payment.status_code} (not paid). Left alone.`);
      stillUnpaid += 1;
      continue;
    }

    if (!APPLY) {
      console.log(`  ->  ${label} - PAID at PayHere (${payment.method || 'PayHere'}). Would settle.`);
      settled += 1;
      continue;
    }

    const changed = await settle(order.id, {
      amount: Number(payment.amount || order.pending_amount || 0),
      currency: payment.currency || getCurrency(),
      method: payment.method || 'PayHere',
      raw: payment,
    });

    console.log(
      changed
        ? `  OK  ${label} - settled as paid (${payment.method || 'PayHere'}).`
        : `  --  ${label} - already settled by another path.`
    );
    if (changed) settled += 1;
  }

  console.log(
    `\n${APPLY ? 'Settled' : 'Would settle'}: ${settled} | not paid at PayHere: ${stillUnpaid} | could not verify: ${unverifiable}`
  );

  if (unverifiable > 0) {
    console.log(
      '\nCould not verify some orders. The Payment Retrieval API needs PAYHERE_APP_ID /\n' +
        'PAYHERE_APP_SECRET set and the domain approved in the PayHere dashboard\n' +
        '(a "Access denied for the domain" warning above means it is not approved yet).'
    );
  }

  if (!APPLY && settled > 0) {
    console.log('\nRe-run with --apply to write these changes.');
  }
};

run()
  .catch((err) => {
    console.error('Reconcile failed:', err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
