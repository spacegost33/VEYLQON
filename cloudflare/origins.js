// Only deployment-operator bindings select origins. Never derive either from
// Host, forwarded headers, the caller's Origin, or CF_PAGES_URL.
export const defaultPagesOrigin = 'https://nova-x-ecosystem.pages.dev';
export const defaultApiOrigin = 'https://nova-x-ecosystem.onrender.com';

export function trustedHttpsOrigin(value) {
  if (typeof value !== 'string' || !value.startsWith('https://')) return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  // Canonical public DNS origin only. No ports, IP literals, path, userinfo,
  // wildcard, query/fragment, local service name or localhost.
  if (url.origin !== value || url.protocol !== 'https:' || url.port ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(url.hostname) ||
      /\.(?:localhost|local|internal|lan|home|invalid)$/.test(url.hostname)) return null;
  return value;
}

export function bridgeOrigins(env = {}) {
  const site = trustedHttpsOrigin(env.NOVA_PAGES_ORIGIN ?? defaultPagesOrigin);
  const api = trustedHttpsOrigin(env.NOVA_API_ORIGIN ?? defaultApiOrigin);
  return site && api && site !== api ? {site, api} : null;
}
