import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { HttpError } from './http.mjs';

// The cookie is an opaque 256-bit capability. Storage alone has neither this
// capability nor the key to the access token. Bind each record to one origin.
export function hostedSessions(store, origin, now = Date.now) {
  const maxAge = 1800;
  const valid = id => /^[A-Za-z0-9_-]{43}$/.test(id);
  const derive = (id, label) => createHash('sha256').update(JSON.stringify([label, origin, id])).digest();
  const path = id => 'admin/' + derive(id, 'lookup').toString('hex');
  const unavailable = () => new HttpError(503, 'UNAVAILABLE', 'Session storage is unavailable. Please try again.');
  return {
    maxAge,
    async create({ accessToken, expiresAt, userId, loginRole }) {
      const id = randomBytes(32).toString('base64url');
      const until = Math.min(now() + maxAge * 1000, expiresAt * 1000 - 30000);
      if (!Number.isFinite(until) || until <= now()) throw unavailable();
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', derive(id, 'token'), iv);
      const data = cipher.update(JSON.stringify({ accessToken, expiresAt, userId, loginRole, until }));
      const packet = Buffer.concat([iv, data, cipher.final(), cipher.getAuthTag()]);
      // Never renew or write back on reads. A stale request cannot resurrect a logout.
      const result = await store.set(path(id), packet.toString('base64'), { onlyIfNew: true });
      if (!result.modified) throw unavailable();
      return id;
    },
    async get(id) {
      if (!valid(id)) return null;
      const raw = await store.get(path(id));
      if (!raw) return null;
      let session;
      try {
        const bytes = Buffer.from(raw, 'base64');
        const cipher = createDecipheriv('aes-256-gcm', derive(id, 'token'), bytes.subarray(0,12));
        cipher.setAuthTag(bytes.subarray(-16));
        session = JSON.parse(Buffer.concat([cipher.update(bytes.subarray(12,-16)), cipher.final()]).toString());
      } catch { return null; }
      if (session.until > now()) return session;
      await store.delete(path(id));
      return null;
    },
    async delete(id) {
      if (valid(id)) await store.delete(path(id));
    }
  };
}
