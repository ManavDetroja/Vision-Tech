// Public base URL for the same-origin or same-site Node API. This contains no credentials.
export const ADMIN_API_BASE_URL = globalThis.location?.origin === 'http://127.0.0.1:5500'
  ? 'http://127.0.0.1:4175'
  : '';
