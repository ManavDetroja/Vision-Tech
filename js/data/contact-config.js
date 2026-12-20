// Public contact publication is opt-in; leave all switches disabled until approved.
export const SHOW_EMAIL = false;
export const SHOW_PHONE = false;
export const SHOW_ADDRESS = false;
export const SHOW_BUSINESS_HOURS = false;
export const SHOW_MAP = false;

export const BUSINESS_EMAIL = '';
export const BUSINESS_PHONE = '';
export const BUSINESS_ADDRESS = '';
export const BUSINESS_HOURS = '';
export const GOOGLE_MAPS_URL = '';

// Hosted pages use their same-origin API. Live Server serves static files only.
export const PUBLIC_API_BASE_URL = '';
const liveServer = 'http://127.0.0.1:5500';
const companion = 'http://127.0.0.1:4175/api/enquiries';
export const ENQUIRY_API_URL = globalThis.location?.origin === liveServer
  ? companion : globalThis.location?.hostname?.endsWith('.github.io') ? '' : '/api/enquiries';

// Never use a display-only catalogue origin as the destination for customer data.
export function enquiryEndpoint(value, site = globalThis.location) {
  if (!site || site.hostname.endsWith('.github.io')) return null;
  if (site.origin === liveServer) return value === companion ? new URL(companion) : null;
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname);
  if (site.protocol !== 'https:' && !(loopback && site.protocol === 'http:')) return null;
  const target = new URL('/api/enquiries', site.origin);
  return value === target.pathname || value === target.href ? target : null;
}
