import { Readable } from 'node:stream';
import { isIP } from 'node:net';
import { handle } from './admin-api.mjs';
import { config, missingConfig } from './api/config.mjs';
import { handleError } from './api/http.mjs';
import { hostedSessions } from './api/hosted-sessions.mjs';
import { roles } from './api/constants.mjs';

// Explicit method and path pairs. Email, invitations, destructive deletes and
// filesystem-dependent uploads are deliberately absent from hosted builds.
const routes = {
  GET: [
    /^\/api\/(?:health|public\/(?:services|contact-settings)|auth\/session)$/,
    /^\/api\/admin\/(?:overview|activity|notifications|assignees)$/,
    /^\/api\/admin\/(?:staff|enquiries)(?:\/[a-f0-9-]{36})?$/,
    /^\/api\/admin\/products(?:\/images\/[a-f0-9-]{36})?$/
  ],
  POST: [
    /^\/api\/(?:enquiries|auth\/(?:login|logout))$/,
    /^\/api\/admin\/(?:notifications\/(?:read-all|[a-f0-9-]{36}\/read)|enquiries\/[a-f0-9-]{36}\/notes|staff\/update|products)$/
  ],
  PATCH: [
    /^\/api\/admin\/enquiries\/[a-f0-9-]{36}\/(?:status|assign|follow-up)$/,
    /^\/api\/admin\/products\/[a-z0-9-]{1,100}$/
  ]
};
const reject = (status, error) => Response.json({error}, {status,headers:{'Cache-Control':'no-store'}});

export async function coreRequest(request, ip, openStore, database) {
  const url = new URL(request.url);
  if (!Object.hasOwn(routes, request.method) || !routes[request.method].some(pattern => pattern.test(url.pathname))) return reject(404,'Not found.');
  if (url.protocol !== 'https:' || url.origin !== config.appOrigin ||
      !database || config.supabaseUrl !== database || missingConfig().length ||
      !config.publishableKey.trim() || !config.secretKey.trim() || config.secretKey === config.publishableKey ||
      config.rateSecret.trim().length < 32 || !isIP(ip) ||
      config.emailProvider !== 'disabled' || process.env.NOTIFICATION_WORKER_ENABLED !== 'false') {
    return reject(503,'Site API configuration is incomplete.');
  }
  const origin = request.headers.get('origin');
  if ((origin || request.method !== 'GET') && origin !== url.origin) return reject(403,'Request origin is not allowed.');
  const limit = url.pathname.startsWith('/api/admin/products') ? 131072 : 32768;
  if (Number(request.headers.get('content-length')) > limit) return reject(413,'Request is too large.');
  const req = request.body ? Readable.fromWeb(request.body) : Readable.from([]);
  req.url = url.pathname + url.search;
  req.method = request.method;
  req.socket = {remoteAddress:ip};
  req.headers = Object.fromEntries(request.headers);
  delete req.headers['x-forwarded-for'];
  req.coreSite = true;
  req.loginRoles = roles;
  const headers = new Headers();
  let response;
  const res = {
    setHeader(k,v) { headers.set(k,v); },
    writeHead(status, fields) {
      this.status = status;
      for (const [k,v] of Object.entries(fields)) headers.set(k,v);
      this.headersSent = true;
    },
    end(body) { response = new Response(body, {status:this.status,headers}); },
    destroy() { response = null; }
  };
  try {
    if (url.pathname.startsWith('/api/admin/') || url.pathname.startsWith('/api/auth/')) {
      req.adminSessions = hostedSessions(openStore(), url.origin);
    }
    await handle(req,res);
  } catch (error) { handleError(error,req,res); }
  return response || reject(500,'Request failed.');
}
