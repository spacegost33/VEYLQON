import {timingSafeEqual} from 'node:crypto';
import {isIP} from 'node:net';
import {assert} from './util.js';

import {defaultPagesOrigin,trustedHttpsOrigin} from '../../cloudflare/origins.js';

// Legacy default still exported for existing fixtures. Resolve configuration
// when checking requests so deployment bindings are evaluated at runtime.
export const pagesOrigin = defaultPagesOrigin;
export function configuredPagesOrigin(value = process.env.NOVA_PAGES_ORIGIN) {
  const origin = trustedHttpsOrigin(value ?? defaultPagesOrigin);
  assert(origin, 'Pages origin is not configured', 503);
  return origin;
}

const secretForm = /^[a-f0-9]{64}$/;

export function pagesClientIP(req, secret = process.env.NOVA_PROXY_SECRET) {
  const supplied = req.headers['x-nova-proxy-secret'];
  const ip = req.headers['x-nova-client-ip'];
  if (supplied === undefined && ip === undefined) return null;
  assert(typeof supplied === 'string' && typeof secret === 'string' &&
    secretForm.test(supplied) && secretForm.test(secret) &&
    timingSafeEqual(Buffer.from(supplied), Buffer.from(secret)) &&
    typeof ip === 'string' && isIP(ip) !== 0,
    'Invalid API bridge credentials', 403);
  return ip;
}
