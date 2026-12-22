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

// An absent setting may use its historical default. Conflicting aliases must
// never select an origin, secret, or feature flag by accident.
export function deploymentSetting(env, suffix, fallback) {
  const next = env['VEYLQON_' + suffix];
  const legacy = env['NOVA_' + suffix];
  if (next !== undefined && legacy !== undefined && next !== legacy) return null;
  return next !== undefined ? next : legacy !== undefined ? legacy : fallback;
}

export function bridgeOrigins(env = {}) {
  const site = trustedHttpsOrigin(deploymentSetting(env, 'PAGES_ORIGIN', defaultPagesOrigin));
  const api = trustedHttpsOrigin(deploymentSetting(env, 'API_ORIGIN', defaultApiOrigin));
  return site && api && site !== api ? {site, api} : null;
}
