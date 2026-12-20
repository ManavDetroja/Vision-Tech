import { coreRequest } from '../services/core-host.mjs';
import { vercelDatabase } from '../services/api/vercel-target.mjs';
import { vercelSessionStore } from '../services/api/vercel-session-store.mjs';

const reject = (status, error) => Response.json({error}, {status, headers:{'Cache-Control':'private, no-store'}});

async function serve(request) {
  const url = new URL(request.url);
  const database = vercelDatabase(process.env);
  // Vercel can terminate TLS before its Node adapter constructs the Request.
  // Never take a replacement hostname or origin from client input.
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const forwardedHost = request.headers.get('x-forwarded-host');
  if (url.protocol === 'http:' && forwardedProto === 'https' && forwardedHost === url.host) {
    url.protocol = 'https:';
  }
  if (!database || url.origin !== process.env.APP_ORIGIN ||
      (forwardedProto && forwardedProto !== 'https') || (forwardedHost && forwardedHost !== url.host)) {
    return reject(503, 'Site API configuration is incomplete.');
  }
  // Vercel can expose the original URL or the internal rewrite. Keep search
  // parameters for pagination. Only the core method/path allowlist can dispatch.
  const routes = url.searchParams.getAll('__vt');
  if (routes.length > 1) return reject(400, 'Invalid route.');
  if (url.pathname === '/api/core') {
    if (!/^(?:auth|admin|public|enquiries|health)(?:\/[a-z0-9-]+)*$/.test(routes[0] || '')) {
      return reject(404, 'Not found.');
    }
    url.pathname = '/api/' + routes[0];
  } else if (routes.length && url.pathname !== '/api/' + routes[0]) {
    return reject(400, 'Invalid route.');
  }
  url.searchParams.delete('__vt');
  const ip = request.headers.get('x-vercel-forwarded-for') || '';
  return coreRequest(new Request(url, request), ip, vercelSessionStore, database);
}

export { serve as GET, serve as POST, serve as PATCH };
