import { HttpError } from './http.mjs';

// This opt-in source is independent of the application's Auth/database target.
// It can only read public records from the owner's designated catalogue.
const origin = 'https://fszrsispjxunckknphaw.supabase.co';

function publicKey() {
  const key = process.env.VISIONTECH_CATALOGUE_PUBLISHABLE_KEY || '';
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    throw new HttpError(503, 'CATALOGUE_CONFIGURATION', 'Catalogue connection is unavailable.');
  }
  return key;
}

async function catalogueFetch(path) {
  const headers = { apikey: publicKey() };
  try {
    return await fetch(origin + path, { headers, redirect: 'error', signal: AbortSignal.timeout(12000) });
  } catch {
    throw new HttpError(503, 'CATALOGUE_UNAVAILABLE', 'Catalogue connection is unavailable.');
  }
}

export async function readCatalogueRows(path) {
  const response = await catalogueFetch(path);
  if (!response.ok) throw new HttpError(502, 'CATALOGUE_READ_FAILED', 'Published products could not be retrieved.');
  const rows = await response.json().catch(() => null);
  if (!Array.isArray(rows)) throw new HttpError(502, 'INVALID_CATALOGUE', 'Catalogue response is unavailable.');
  return rows;
}

export async function stagedPhotograph(id) {
  return catalogueFetch('/functions/v1/published-product-image/' + encodeURIComponent(id));
}
