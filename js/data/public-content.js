import { PUBLIC_API_BASE_URL, ENQUIRY_API_URL } from './contact-config.js';

// Only the known static Live Server origin has a separate companion API.
export const companionOrigin = ENQUIRY_API_URL.startsWith('http://127.0.0.1:4175/')
  ? new URL(ENQUIRY_API_URL).origin : '';

export async function publicCollection(key, staticCollection, localPublished) {
  const origin = PUBLIC_API_BASE_URL || companionOrigin;
  const local = !PUBLIC_API_BASE_URL && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  let response;
  try {
    response = await fetch(origin + '/api/public/' + key, {
      cache: 'no-store', ...(companionOrigin ? { signal: AbortSignal.timeout(3500) } : {})
    });
  } catch (error) {
    if (local && companionOrigin) return staticCollection();
    throw error;
  }
  if (local && !companionOrigin && (response.status === 404 ||
      (response.ok && response.headers.get('content-type')?.includes('text/html')))) return staticCollection();
  if (!response.ok) throw new Error('Published ' + key + ' are temporarily unavailable.');
  const data = await response.json();
  if (!Array.isArray(data[key])) throw new Error('Invalid published collection.');
  return local && companionOrigin && localPublished ? localPublished(data[key]) : data[key];
}
