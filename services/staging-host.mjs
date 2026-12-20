import { realpath, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { serveSiteFile } from './api/static-site.mjs';
import { notificationWorkerEnabled, startNotificationWorker } from './api/notification-mail.mjs';
import { reply } from './api/http.mjs';
import { createApiServer } from './admin-api.mjs';
import { config, missingConfig } from './api/config.mjs';

const root = await realpath(process.env.STAGING_SITE_DIRECTORY || '/srv/site');
const loopback = process.env.STAGING_LOOPBACK_TEST === '1';
const origin = new URL(config.appOrigin);
const fixture = loopback && origin.protocol === 'http:' && origin.hostname === '127.0.0.1' &&
  /^http:\/\/127\.0\.0\.1:\d+$/.test(config.supabaseUrl) && process.env.NOTIFICATION_WORKER_ENABLED === 'false';
if (missingConfig().length || (!fixture && config.supabaseUrl !== 'https://fszrsispjxunckknphaw.supabase.co') ||
    !(origin.protocol === 'https:' || (loopback && origin.hostname === '127.0.0.1'))) {
  throw Error('Staging configuration or origin mismatch.');
}
await stat(resolve(root, 'index.html'));
const ingressKey = process.env.STAGING_INGRESS_SECRET || '';
if (!loopback && !/^[A-Za-z0-9_-]{43,128}$/.test(ingressKey)) {
  throw Error('Configure the staging ingress secret before starting the hosted API.');
}
const enabled = process.env.STAGING_PRODUCT_EDITOR_ENABLED === 'true';
const mailEnabled = process.env.STAGING_MAIL_APPROVED === 'true';
async function stageRoute(req, res) {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (req.method === 'GET' && path === '/healthz') {
    res.writeHead(200, { 'Cache-Control': 'no-store' }).end('ready');
    return true;
  }
  if (!loopback || ingressKey) {
    const supplied = Buffer.from(req.headers['x-visiontech-ingress'] || '');
    const expected = Buffer.from(ingressKey);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      reply(res, 403, { error: 'Private staging origin.' });
      return true;
    }
  }
  // This legacy proxy has a separate admission gate. Never advertise a paused form as ready.
  req.enquiriesPaused = !mailEnabled;
  if (!mailEnabled && req.method === 'POST' &&
      (['/api/enquiries', '/api/enquiries/code', '/api/auth/password-reset', '/api/admin/staff/invite'].includes(path) ||
       /^\/api\/admin\/email-outbox\/[^/]+\/retry$/i.test(path))) {
    reply(res, 503, { error: 'Staging email delivery is paused.' });
    return true;
  }
  if (!enabled && (path === '/admin/products.html' || /^\/api\/admin\/products(?:\/|$)/.test(path))) {
    if (path.startsWith('/api/')) reply(res, 503, { error: 'Product editor is disabled.' });
    else res.writeHead(503, {'Cache-Control': 'no-store'}).end('Product editor is disabled.');
    return true;
  }
  if (path.startsWith('/api/')) return false;
  return serveSiteFile(req,res,root);
}
export const server = createApiServer(stageRoute);
if (mailEnabled && notificationWorkerEnabled()) {
  server.once('listening', () => server.once('close', startNotificationWorker()));
}
server.requestTimeout = 60000;
server.listen(Number(process.env.PORT || 10000), loopback ? '127.0.0.1' : '0.0.0.0', () => console.log('Staging catalogue listener ready.'));
