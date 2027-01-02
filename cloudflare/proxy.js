import {bridgeOrigins,deploymentSetting,trustedPagesRequestOrigin} from './origins.js';
const hexSecret = /^[a-f0-9]{64}$/;
const reply = (status, error) => Response.json({error}, {
  status, headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}
});

export async function forward({request, env}, call = fetch) {
  const configured = bridgeOrigins(env);
  if (!configured) return reply(503, 'API bridge origin is not configured');
  const {site: SITE,api: BACKEND} = configured;
  const url = new URL(request.url);
  if (!trustedPagesRequestOrigin(url.origin,SITE,url.pathname)) return reply(403, 'Use the production VEYLQON website');
  if (!(url.pathname.startsWith('/api/') || url.pathname === '/health'))
    return reply(404, 'Endpoint not found');
  const method = request.method;
  if (!['GET','HEAD','POST','PUT','PATCH','DELETE'].includes(method))
    return reply(405, 'Method not allowed');
  const origin = request.headers.get('Origin');
  if ((origin && origin !== url.origin) ||
      request.headers.get('Sec-Fetch-Site') === 'cross-site' ||
      (!['GET','HEAD'].includes(method) && origin !== url.origin))
    return reply(403, 'Cross-origin request rejected');
  const secret = deploymentSetting(env, 'PROXY_SECRET');
  const ip = request.headers.get('CF-Connecting-IP');
  if (!hexSecret.test(secret || '') || !ip)
    return reply(503, 'API bridge is not configured');
  const upstream = new URL(BACKEND);
  upstream.pathname = url.pathname;
  upstream.search = url.search;
  const headers = new Headers();
  for (const key of ['accept','authorization','content-type','cookie','origin','sec-fetch-site','user-agent','range']) {
    const value = request.headers.get(key);
    if (value !== null) headers.set(key, value);
  }
  headers.set('X-Nova-Proxy-Secret', secret);
  headers.set('X-Nova-Client-IP', ip);
  try {
    const response = await call(upstream, {
      method, headers,
      body: ['GET','HEAD'].includes(method) ? undefined : request.body,
      redirect: 'manual',
      cache: 'no-store'
    });
    if (response.status >= 300 && response.status < 400 && response.status !== 304)
      return reply(502, 'Unexpected API redirect');
    const output = new Response(response.body, response);
    output.headers.set('Cache-Control', 'no-store');
    return output;
  } catch {
    return reply(502, 'Backend temporarily unavailable');
  }
}
