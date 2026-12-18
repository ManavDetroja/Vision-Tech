import { sb } from './supabase.mjs';
import { HttpError } from './http.mjs';

const table = '/rest/v1/visiontech_admin_sessions';
function hash(key) {
  const match = /^admin\/([0-9a-f]{64})$/.exec(key);
  if (!match) throw new Error('Invalid session key.');
  return match[1];
}
async function storage(path, options) {
  try {
    return await sb(table + path, { ...options, service: true });
  } catch {
    throw new HttpError(503, 'UNAVAILABLE', 'Session storage is unavailable. Please try again.');
  }
}

// hostedSessions supplies only hashes and authenticated ciphertext. Reads never
// renew sessions. The database supplies an independent maximum retention time.
export function vercelSessionStore() {
  return {
    async set(key, ciphertext, { onlyIfNew } = {}) {
      const session_hash = hash(key);
      if (!onlyIfNew) throw new Error('Session replacement is disabled.');
      await storage('?expires_at=lt.' + encodeURIComponent(new Date().toISOString()), { method: 'DELETE' });
      await storage('', { method: 'POST', body: { session_hash, ciphertext } });
      return { modified: true };
    },
    async get(key) {
      const rows = await storage('?select=ciphertext&session_hash=eq.' + hash(key) + '&expires_at=gt.' + encodeURIComponent(new Date().toISOString()));
      if (!Array.isArray(rows) || rows.length > 1 || (rows.length && typeof rows[0]?.ciphertext !== 'string')) {
        throw new HttpError(503, 'UNAVAILABLE', 'Session storage is unavailable. Please try again.');
      }
      return rows[0]?.ciphertext ?? null;
    },
    async delete(key) {
      await storage('?session_hash=eq.' + hash(key), { method: 'DELETE' });
    }
  };
}
