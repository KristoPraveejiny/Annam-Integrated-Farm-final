import '../loadEnv.js';
import { pool } from '../db.js';
import {
  getAccessToken,
  isSandbox,
  isPayhereConfigured,
  getBaseUrl,
  buildCheckout,
  isApprovedDomain,
  getApprovedDomains,
} from '../services/payhereService.js';

/**
 * Answers one question: can a payment actually complete right now?
 *
 * A PayHere payment only confirms if every link in the chain is up - the app, the
 * backend, and a public URL PayHere can call back on. The tunnel is the fragile
 * link: when it dies, checkout still works and the customer is still charged, but
 * the IPN never arrives and the order is stranded at 'pending' with no sign that
 * anything is wrong. That failure is invisible until a manager notices an order
 * that will not settle, which is why it is worth a command of its own.
 *
 * Run it before a demo, and whenever a payment does not confirm.
 *
 *   node scripts/check_payhere_ready.js
 */

const LOCAL_APP = 'http://localhost:5173';
const LOCAL_API = 'http://localhost:5000/api/marketplace/products';

let failures = 0;
let warnings = 0;

const pass = (label, detail = '') => console.log(`  OK    ${label}${detail ? ` - ${detail}` : ''}`);
const warn = (label, detail = '') => {
  warnings += 1;
  console.log(`  WARN  ${label}${detail ? ` - ${detail}` : ''}`);
};
const fail = (label, detail = '') => {
  failures += 1;
  console.log(`  FAIL  ${label}${detail ? ` - ${detail}` : ''}`);
};

/** HEAD-ish probe that never throws; returns the status code or null. */
const probe = async (url, { method = 'GET', timeoutMs = 15000 } = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method, signal: controller.signal, redirect: 'manual' });
    return res.status;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const run = async () => {
  console.log(`\nPayHere readiness - mode: ${isSandbox() ? 'sandbox' : 'LIVE'} (${getBaseUrl()})\n`);

  // --- 1. Credentials -------------------------------------------------------
  console.log('Credentials');
  if (isPayhereConfigured()) {
    pass('merchant id / secret set');
  } else {
    fail('merchant id / secret missing', 'set PAYHERE_MERCHANT_ID and PAYHERE_MERCHANT_SECRET');
  }

  if (process.env.PAYHERE_APP_ID && process.env.PAYHERE_APP_SECRET) {
    pass('app id / secret set');
  } else {
    warn('app id / secret missing', 'the retrieval fallback and reconcile script cannot run');
  }

  // --- 2. Local services ----------------------------------------------------
  console.log('\nLocal services');
  const appStatus = await probe(LOCAL_APP, { timeoutMs: 6000 });
  appStatus === 200 ? pass('vite on 5173') : fail('vite on 5173', appStatus ? `HTTP ${appStatus}` : 'not responding');

  const apiStatus = await probe(LOCAL_API, { timeoutMs: 6000 });
  apiStatus === 200 ? pass('backend on 5000') : fail('backend on 5000', apiStatus ? `HTTP ${apiStatus}` : 'not responding');

  // --- 3. Public reachability ----------------------------------------------
  // This is the check that catches a silently dead tunnel.
  console.log('\nPublic reachability');
  const publicUrl = process.env.APP_PUBLIC_URL;
  if (!publicUrl || publicUrl.includes('localhost')) {
    warn('APP_PUBLIC_URL is localhost', 'a phone cannot use this, and PayHere will not accept it');
  } else {
    const status = await probe(publicUrl);
    status && status < 500
      ? pass('app reachable publicly', publicUrl)
      : fail('app NOT reachable publicly', `${publicUrl}${status ? ` - HTTP ${status}` : ' - no connection (tunnel down?)'}`);
  }

  const notifyUrl = process.env.PAYHERE_NOTIFY_URL;
  if (!notifyUrl) {
    warn('PAYHERE_NOTIFY_URL not set', 'falls back to API_PUBLIC_URL, which PayHere may not reach');
  } else {
    // The IPN is a POST; a GET reaching the router at all is enough to prove the path.
    const status = await probe(notifyUrl, { method: 'POST' });
    status && status < 500
      ? pass('notify URL reachable', notifyUrl)
      : fail(
          'notify URL NOT reachable',
          `${notifyUrl}${status ? ` - HTTP ${status}` : ' - no connection'}. Payments will never confirm.`
        );
  }

  // --- 4. Checkout domain authorization ------------------------------------
  // The gate that actually stops a payment on a phone, and the one nothing else here
  // catches: PayHere decides whether a checkout may start from the Referer of the page
  // posting the form, and refuses any domain the merchant account has not approved.
  // Every other check can pass - tunnel up, site loading, QR scanning - while this one
  // fails, because the site being reachable says nothing about it being approved.
  //
  // So post a checkout exactly as the browser would and read the answer back. Nothing
  // is charged and no order exists locally: the response is only the hosted payment
  // page that would have been shown to the customer.
  console.log('\nCheckout domain authorization');
  const appOrigin = (process.env.APP_PUBLIC_URL || LOCAL_APP).replace(/\/$/, '');
  const appHost = (() => {
    try {
      return new URL(appOrigin).host;
    } catch {
      return appOrigin;
    }
  })();

  const probeCheckout = buildCheckout({
    orderId: `READY-${Date.now()}`,
    amount: 100,
    items: 'Readiness probe',
    customer: { firstName: 'Readiness', lastName: 'Probe', email: 'probe@example.com' },
    returnUrl: `${appOrigin}/marketplace/cart`,
    cancelUrl: `${appOrigin}/marketplace/cart`,
    notifyUrl: process.env.PAYHERE_NOTIFY_URL || `${appOrigin}/api/marketplace/payhere/notify`,
  });

  // Sampled rather than asked once, because the answer is not always stable. A domain
  // part-way through approval is accepted by some of PayHere's nodes and refused by
  // others - measured here at 9 refusals out of 12 identical requests for a domain that
  // a single probe had just called fine. One probe would report whichever node answered
  // and call a half-broken setup ready, so take several and treat any refusal as a fail:
  // a customer only has to land on the wrong node once to lose the payment.
  const ATTEMPTS = 4;
  let refused = 0;
  let unreachable = 0;

  for (let i = 0; i < ATTEMPTS; i += 1) {
    const res = await fetch(probeCheckout.action, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: `${appOrigin}/marketplace/cart`,
        // Discourage connection reuse, so the samples have a chance of reaching
        // different nodes rather than re-asking the one that answered first.
        Connection: 'close',
      },
      body: new URLSearchParams(probeCheckout.fields).toString(),
    }).catch(() => null);

    if (!res) {
      unreachable += 1;
    } else if (/unauthorized payment request/i.test((await res.text()).replace(/<[^>]*>/g, ' '))) {
      refused += 1;
    }
  }

  if (unreachable === ATTEMPTS) {
    warn('could not reach the PayHere checkout page', 'no connection');
  } else if (refused === 0) {
    pass('checkout accepted from', `${appHost} (${ATTEMPTS}/${ATTEMPTS} attempts)`);
  } else {
    fail(
      `checkout REFUSED from ${appHost}`,
      `${refused} of ${ATTEMPTS} attempts rejected with "Unauthorized payment request". `
        + (refused < ATTEMPTS ? 'Intermittent, so the setup is half-right. ' : '')
        + 'PayHere gives that one message for two different faults, so check both at '
        + 'Settings > Domains & Credentials: (1) this domain is not approved on the account, or '
        + `(2) PAYHERE_MERCHANT_SECRET is not the secret issued for ${appHost} - the secret is `
        + 'per-domain, so the one that works on localhost is refused here. Until this reads clean '
        + 'a phone cannot pay, even though the site loads and QR codes scan fine.'
    );
  }

  // The app refuses a checkout from an unapproved origin before reserving stock, which
  // only works while this local list matches what the dashboard actually approved.
  const approved = getApprovedDomains();
  if (approved.length === 0) {
    warn(
      'PAYHERE_APPROVED_DOMAINS not set',
      'a checkout from an unapproved domain will reserve stock before PayHere rejects it'
    );
  } else if (!isApprovedDomain(appHost.replace(/:.*$/, ''))) {
    warn(`${appHost} is not in PAYHERE_APPROVED_DOMAINS`, `listed: ${approved.join(', ')}`);
  } else {
    pass('PAYHERE_APPROVED_DOMAINS covers', appHost);
  }

  // --- 5. Retrieval API -----------------------------------------------------
  console.log('\nPayHere retrieval API (fallback + reconcile)');
  const token = await getAccessToken();
  if (!token) {
    warn('could not get an access token', 'check PAYHERE_APP_ID / PAYHERE_APP_SECRET');
  } else {
    pass('access token acquired');
    const res = await fetch(`${getBaseUrl()}/merchant/v1/payment/search?order_id=readiness-probe`, {
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    const message = String(body?.msg || '');

    if (/domain/i.test(message)) {
      fail('domain not approved', `"${message}" - approve it in PayHere: Settings > Domains & Credentials`);
    } else {
      // "no records" for a made-up order id is the healthy answer.
      pass('retrieval API responding', message || 'ok');
    }
  }

  // --- 6. Stuck payments ----------------------------------------------------
  console.log('\nUnconfirmed payments');
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS pending
       FROM payments pm JOIN orders o ON o.id = pm.order_id
      WHERE pm.provider = 'PayHere' AND pm.status = 'pending' AND o.status <> 'cancelled'`
  );
  const pending = rows[0]?.pending ?? 0;
  if (pending === 0) {
    pass('no unconfirmed PayHere payments');
  } else {
    warn(`${pending} unconfirmed payment(s)`, 'run: node scripts/reconcile_payhere_payments.js');
  }

  // --- Summary --------------------------------------------------------------
  console.log(
    failures === 0
      ? `\nReady to take payments.${warnings ? ` (${warnings} warning(s))` : ''}\n`
      : `\n${failures} blocking problem(s) - payments will not confirm until these are fixed.\n`
  );
  process.exitCode = failures === 0 ? 0 : 1;
};

run()
  .catch((err) => {
    console.error('Readiness check failed:', err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
