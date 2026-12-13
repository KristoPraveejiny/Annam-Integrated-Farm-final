import crypto from 'crypto';

/**
 * PayHere gateway integration.
 *
 * Two different credential pairs are involved:
 *  - Merchant ID + Merchant Secret : used to build/verify the checkout hash.
 *  - App ID + App Secret           : used for the OAuth-protected Payment
 *                                    Retrieval API (verifying a payment
 *                                    server-side without waiting for the IPN).
 */

const SANDBOX_BASE = 'https://sandbox.payhere.lk';
const LIVE_BASE = 'https://www.payhere.lk';

export function isSandbox() {
  return String(process.env.PAYHERE_MODE || 'sandbox').toLowerCase() !== 'live';
}

export function getBaseUrl() {
  return isSandbox() ? SANDBOX_BASE : LIVE_BASE;
}

export function getCheckoutUrl() {
  return `${getBaseUrl()}/pay/checkout`;
}

export function getCurrency() {
  return (process.env.PAYHERE_CURRENCY || 'LKR').toUpperCase();
}

/** PayHere refuses any payment below this amount. */
export function getMinimumAmount() {
  return Number(process.env.PAYHERE_MIN_AMOUNT || 30);
}

export function isPayhereConfigured() {
  return Boolean(process.env.PAYHERE_MERCHANT_ID && process.env.PAYHERE_MERCHANT_SECRET);
}

/**
 * Hostnames approved on the merchant account (Settings > Domains & Credentials).
 *
 * PayHere reads the Referer header - the domain of the page that posts the form - to
 * decide which domain a checkout belongs to. Measured against the sandbox gateway,
 * return_url, cancel_url and notify_url have no bearing on it: they can all sit on an
 * unapproved domain and the checkout still opens, while the Referer's domain decides
 * the outcome. Sending no Referer at all is refused, so there is nothing to work
 * around in code - the page has to be served from a domain PayHere accepts.
 *
 * Note that "Unauthorized payment request" does not identify which fault it is. The
 * merchant secret is issued per domain and the hash is checked against the secret for
 * the Referer's domain, so an unapproved domain and a secret belonging to a different
 * domain produce that same message - verified by posting a deliberately wrong secret
 * from an approved domain, which is refused identically. When a checkout is refused
 * from one domain but accepted from another, suspect the secret before the approval.
 *
 * Listing the approved domains here buys one thing: a doomed checkout can be turned
 * away before it reserves stock, instead of the customer being dropped on PayHere's
 * error page with the inventory already spent.
 *
 * An entry beginning with a dot matches any subdomain of it (".ngrok-free.dev").
 */
export function getApprovedDomains() {
  return String(process.env.PAYHERE_APPROVED_DOMAINS || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    // Tolerate a full URL being pasted in, since that is what the dashboard shows.
    .map((entry) => entry.replace(/^[a-z]+:\/\//, '').replace(/[/:].*$/, ''));
}

/**
 * Unconfigured, this claims nothing and every checkout proceeds as before - the
 * list is a local mirror of the dashboard, so an empty one means "not known here",
 * never "nothing is approved".
 */
export function isApprovedDomain(hostname) {
  const approved = getApprovedDomains();
  if (approved.length === 0) return true;

  const host = String(hostname || '').toLowerCase();
  return approved.some((entry) => (entry.startsWith('.') ? host.endsWith(entry) : host === entry));
}

const md5 = (value) => crypto.createHash('md5').update(String(value)).digest('hex').toUpperCase();

/** PayHere expects amounts as a plain 2-decimal string, no thousands separators. */
export function formatAmount(amount) {
  return Number(amount || 0).toFixed(2);
}

/**
 * The merchant secret is issued per domain, not per account.
 *
 * PayHere's Integrations page lists one row per registered domain, each with its own
 * Merchant Secret, and it validates a checkout's hash against the secret belonging to
 * the domain the checkout came from. So a single secret in the environment only ever
 * works from one origin: with localhost's secret configured, a checkout served from a
 * tunnel host is refused as "Unauthorized payment request" - the same message an
 * unregistered domain gives, which makes the two easy to confuse.
 *
 * PAYHERE_DOMAIN_SECRETS carries the others as `domain=secret` pairs, so the laptop on
 * localhost and a phone on the tunnel can both pay without swapping configuration
 * between them. PAYHERE_MERCHANT_SECRET stays the fallback for any domain not listed.
 */
export function getDomainSecrets() {
  const map = new Map();
  for (const pair of String(process.env.PAYHERE_DOMAIN_SECRETS || '').split(',')) {
    const at = pair.indexOf('=');
    if (at === -1) continue;
    const domain = pair.slice(0, at).trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/:].*$/, '');
    const secret = pair.slice(at + 1).trim();
    if (domain && secret) map.set(domain, secret);
  }
  return map;
}

export function getMerchantSecret(hostname) {
  const host = String(hostname || '').toLowerCase();
  return getDomainSecrets().get(host) || process.env.PAYHERE_MERCHANT_SECRET;
}

/** Every secret that could have signed an inbound callback, most specific first. */
export function getAllMerchantSecrets() {
  const secrets = [...getDomainSecrets().values()];
  if (process.env.PAYHERE_MERCHANT_SECRET) secrets.push(process.env.PAYHERE_MERCHANT_SECRET);
  return [...new Set(secrets.filter(Boolean))];
}

/**
 * hash = MD5(merchant_id + order_id + amount + currency + MD5(merchant_secret))
 *
 * `domain` picks which registered domain's secret signs it; omitted, the default is used.
 */
export function buildCheckoutHash({ orderId, amount, currency, domain }) {
  const merchantId = process.env.PAYHERE_MERCHANT_ID;
  const merchantSecret = getMerchantSecret(domain);
  return md5(`${merchantId}${orderId}${formatAmount(amount)}${currency}${md5(merchantSecret)}`);
}

/**
 * Builds the form the browser posts to PayHere's hosted checkout page.
 */
export function buildCheckout({ orderId, amount, currency = getCurrency(), items, customer, returnUrl, cancelUrl, notifyUrl, domain }) {
  const fields = {
    merchant_id: process.env.PAYHERE_MERCHANT_ID,
    return_url: returnUrl,
    cancel_url: cancelUrl,
    notify_url: notifyUrl,
    order_id: orderId,
    items: String(items || 'Order').slice(0, 100),
    currency,
    amount: formatAmount(amount),
    first_name: customer?.firstName || 'Customer',
    last_name: customer?.lastName || '',
    email: customer?.email || '',
    phone: customer?.phone || '',
    address: customer?.address || 'N/A',
    city: customer?.city || 'N/A',
    country: customer?.country || 'Sri Lanka',
    hash: buildCheckoutHash({ orderId, amount, currency, domain }),
  };

  return { action: getCheckoutUrl(), fields };
}

/**
 * Verifies an IPN callback.
 * md5sig = MD5(merchant_id + order_id + payhere_amount + payhere_currency + status_code + MD5(merchant_secret))
 *
 * PayHere signs the callback with the secret of the domain the payment was made from,
 * and the callback itself carries no hint of which that was - so every configured
 * secret has to be tried. Checking only the default one would silently reject genuine
 * callbacks for payments made from any other registered domain, leaving those orders
 * pending forever with nothing in the log to say why.
 */
export function verifyIpnSignature(body) {
  const received = String(body.md5sig || '').toUpperCase();
  if (!received) return false;

  return getAllMerchantSecrets().some(
    (secret) =>
      md5(
        `${body.merchant_id}${body.order_id}${body.payhere_amount}${body.payhere_currency}${body.status_code}${md5(secret)}`
      ) === received
  );
}

let cachedToken = null;

/** OAuth client-credentials token from the App ID / App Secret pair. */
export async function getAccessToken() {
  const appId = process.env.PAYHERE_APP_ID;
  const appSecret = process.env.PAYHERE_APP_SECRET;
  if (!appId || !appSecret) return null;

  if (cachedToken && cachedToken.expiresAt > Date.now() + 30000) {
    return cachedToken.token;
  }

  const basic = Buffer.from(`${appId}:${appSecret}`).toString('base64');
  const res = await fetch(`${getBaseUrl()}/merchant/v1/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!res.ok) {
    console.error('PayHere token request failed:', res.status, await res.text());
    return null;
  }

  const data = await res.json();
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + Number(data.expires_in || 600) * 1000,
  };
  return cachedToken.token;
}

/**
 * Looks a payment up by our order id. Returns the PayHere payment record, or
 * null when it cannot be verified (no token, domain not whitelisted, no payment yet).
 */
export async function retrievePayment(orderId) {
  try {
    const token = await getAccessToken();
    if (!token) return null;

    const res = await fetch(`${getBaseUrl()}/merchant/v1/payment/search?order_id=${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.status !== 1 || !Array.isArray(data.data) || data.data.length === 0) {
      if (data?.msg) console.warn('PayHere retrieval:', data.msg);
      return null;
    }

    return data.data[0];
  } catch (err) {
    console.error('PayHere retrieval failed:', err?.message || err);
    return null;
  }
}

/** PayHere status codes: 2 = success, 0 = pending, -1 = cancelled, -2 = failed, -3 = chargedback. */
export function isPaidStatus(statusCode) {
  return Number(statusCode) === 2;
}
