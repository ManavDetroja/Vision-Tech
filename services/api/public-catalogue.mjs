import { publicDatabaseReady } from './config.mjs';
import { HttpError, handleError, reply } from './http.mjs';
import { sb } from './supabase.mjs';
import { attachPublishedMedia, servePhoto } from './product-media.mjs';

export async function publicCatalogue(req, res, imageId = null) {
  // GitHub Pages serves static HTML. These two read-only routes accept its origin.
  if (req.headers.origin === 'https://manavdetroja.github.io') {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
  }
  res.setHeader('Vary', 'Origin');
  if (req.method !== 'GET') return reply(res, 405, { error: 'Use GET.' }, { Allow: 'GET' });

  try {
    if (!publicDatabaseReady()) {
      throw new HttpError(503, 'CATALOGUE_CONFIGURATION', 'Catalogue connection is unavailable.');
    }
    if (imageId !== null) {
      return await servePhoto(res, imageId);
    }

    const rows = [];
    for (let offset = 0; ; offset += 100) {
      const page = await sb('/rest/v1/products?select=id,model,category_id,record&is_visible=eq.true&order=model.asc&limit=100&offset=' + offset);
      if (!Array.isArray(page)) throw new HttpError(502, 'INVALID_CATALOGUE', 'Catalogue response is unavailable.');
      rows.push(...page);
      if (page.length < 100) break;
    }
    return reply(res, 200, { products: await attachPublishedMedia(rows) });
  } catch (error) {
    handleError(error, req, res);
  }
}
