export const STATIC_ADMIN_HOST = Boolean(globalThis.location?.hostname?.endsWith('.github.io'));
export const STATIC_ADMIN_MESSAGE = 'Staff sign-in is available on the private admin site. Open the address supplied by your administrator.';

// Public base URL for the same-origin or same-site Node API. This contains no credentials.
export const ADMIN_API_BASE_URL = globalThis.location?.origin === 'http://127.0.0.1:5500'
  ? 'http://127.0.0.1:4175'
  : '';
