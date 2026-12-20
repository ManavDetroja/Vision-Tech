import { Readable } from 'node:stream';
import { isIP } from 'node:net';
import { handle } from './admin-api.mjs';
import { config, missingConfig } from './api/config.mjs';
import { handleError } from './api/http.mjs';
import { hostedSessions } from './api/hosted-sessions.mjs';
import { managers } from './api/permissions.mjs';

const routes = {
  GET: /^\/api\/(?:health|public\/(?:services|contact-settings)|auth\/session|admin\/(?:overview|activity|notifications|enquiries(?:\/[a-f0-9-]{36})?))$/,
  POST: /^\/api\/(?:enquiries|auth\/(?:login|logout)|admin\/notifications\/(?:read-all|[a-f0-9-]{36}\/read))$/,
  PATCH: /^\/api\/admin\/enquiries\/[a-f0-9-]{36}\/status$/
};
const reject = (status, error) => Response.json({error}, {status,headers:{'Cache-Control':'no-store'}});

export async function coreRequest(request, ip, openStore, database) {
  const url = new URL(request.url);
  if (!Object.hasOwn(routes, request.method) || !routes[request.method].test(url.pathname)) return reject(404,'Not found.');
  if (url.protocol !== 'https:' || url.origin !== config.appOrigin ||
      !database || config.supabaseUrl !== database || missingConfig().length ||
      !config.publishableKey.trim() || !config.secretKey.trim() || config.secretKey === config.publishableKey ||
      config.rateSecret.trim().length < 32 || !isIP(ip) ||
      config.emailProvider !== 'disabled' || process.env.NOTIFICATION_WORKER_ENABLED !== 'false') {
    return reject(503,'Site API configuration is incomplete.');
  }
  const origin = request.headers.get('origin');
  if ((origin || request.method !== 'GET') && origin !== url.origin) return reject(403,'Request origin is not allowed.');
  if (Number(request.headers.get('content-length')) > 32768) return reject(413,'Request is too large.');
  const req = request.body ? Readable.fromWeb(request.body) : Readable.from([]);
  req.url = url.pathname + url.search;
  req.method = request.method;
  req.socket = {remoteAddress:ip};
  req.headers = Object.fromEntries(request.headers);
  delete req.headers['x-forwarded-for'];
  req.coreSite = true;
  req.loginRoles = managers;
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
