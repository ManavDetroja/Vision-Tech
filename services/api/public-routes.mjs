import { missingPublicConfig } from './config.mjs';
import { reply, readJson, sameOrigin, HttpError } from './http.mjs';
import { validateEnquiry } from './validation.mjs';
import { createRateLimiter, clientHash } from './rate-limit.mjs';
import { saveEnquiry } from './enquiry-service.mjs';
import { sb } from './supabase.mjs';

import { issueCode, enquiryProof } from './enquiry-verification.mjs';

const permit = createRateLimiter();
let healthResult; let healthExpires = 0; let healthPending;
async function readiness() {
  if (missingPublicConfig().length) return { ready: false, configured: false, databaseReachable: false };
  if (healthResult && Date.now() < healthExpires) return healthResult;
  if (!healthPending) healthPending = (async () => {
    let databaseReachable = false;
    try { databaseReachable = Array.isArray(await sb('/rest/v1/enquiries?select=id&limit=0', { service: true })); } catch { /* Redacted public status only. */ }
    healthResult = { ready: databaseReachable, configured: true, databaseReachable };
    healthExpires = Date.now() + 10000;
    healthPending = null;
    return healthResult;
  })();
  return healthPending;
}

export async function publicRoutes(req, res, path) {
  if (path === '/api/health' && req.method === 'GET') {
    const health = await readiness();
    reply(res, health.ready ? 200 : 503, health);
    return true;
  }
  if (!['/api/enquiries', '/api/enquiries/code'].includes(path) || req.method !== 'POST') return false;
  if (!sameOrigin(req)) throw new HttpError(403, 'FORBIDDEN', 'Request origin is not allowed.');
  if (missingPublicConfig().length) throw new HttpError(503, 'UNAVAILABLE', 'Enquiry submission is not available yet.');
  const rateHash = clientHash(req);
  if (!permit(rateHash)) {
    reply(res, 429, { error: 'Too many requests. Please wait and try again.' }, { 'Retry-After': '60' });
    return true;
  }
  const key = req.headers['idempotency-key'] || '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
    throw new HttpError(400, 'BAD_REQUEST', 'Refresh the page and try again.');
  }
  const body = await readJson(req);
  const payload = validateEnquiry(body);
  if (Array.isArray(payload)) {
    reply(res, 422, { error: payload[0], fields: payload });
    return true;
  }
  if (!payload.email) throw new HttpError(422, 'EMAIL_REQUIRED', 'Enter an email address to verify this enquiry.');
  if (path.endsWith('/code')) {
    reply(res, 202, await issueCode(payload, key, rateHash));
    return true;
  }
  if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) {
    throw new HttpError(422, 'CODE_REQUIRED', 'Enter the six-digit code sent to your email.');
  }
  const result = await saveEnquiry(payload, key, rateHash, enquiryProof(payload, key, body.code));
  reply(res, result.duplicate ? 200 : 201, { accepted: true, enquiryId: result.enquiryCode, savedAt: result.createdAt });
  return true;
}
