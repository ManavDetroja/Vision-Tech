import { PUBLIC_API_BASE_URL, ENQUIRY_API_URL } from './contact-config.js';

// Only the known static Live Server origin has a separate companion API.
export const companionOrigin = ENQUIRY_API_URL.startsWith('http://127.0.0.1:4175/')
  ? new URL(ENQUIRY_API_URL).origin : '';

// The project homepage on GitHub identifies this Vercel host. Use its catalogue
// handlers only on the project's Pages site. Other hosted sites use their own API.
const projectPages = globalThis.location?.origin === 'https://manavdetroja.github.io' &&
  /^\/Vision-Tech(?:\/|$)/.test(globalThis.location.pathname);
export const catalogueOrigin = PUBLIC_API_BASE_URL || companionOrigin ||
  (projectPages ? 'https://vision-tech-chi.vercel.app' : '');

export async function publicCollection(key, staticCollection, localPublished) {
  const origin = catalogueOrigin;
  const local = !PUBLIC_API_BASE_URL && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  let response;
  try {
    response = await fetch(origin + '/api/public/' + key, {
      // A protected Preview needs its access cookie. Cross-origin calls stay anonymous.
      cache: 'no-store', credentials: 'same-origin', redirect: 'error',
      signal: AbortSignal.timeout(companionOrigin ? 3500 : 20000)
    });
  } catch (error) {
    if (local && companionOrigin) return staticCollection();
    throw error;
  }
  if (local && !companionOrigin && (response.status === 404 ||
      (response.ok && response.headers.get('content-type')?.includes('text/html')))) return staticCollection();
  if (!response.ok) throw new Error('HTTP_' + response.status);
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('EXPECTED_JSON');
  const data = await response.json();
  if (!Array.isArray(data[key])) throw new Error('Invalid published collection.');
  return local && companionOrigin && localPublished ? localPublished(data[key]) : data[key];
}
