import { publicDatabaseReady } from './config.mjs';
import { HttpError, handleError, reply } from './http.mjs';
import { sb } from './supabase.mjs';
import { attachPublishedMedia, servePhoto, validMediaId } from './product-media.mjs';
import { readCatalogueRows, stagedPhotograph } from './staging-catalogue.mjs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export async function publicCatalogue(req, res, imageId = null) {
  // GitHub Pages serves static HTML. These two read-only routes accept its origin.
  if (req.headers.origin === 'https://manavdetroja.github.io') {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
  }
  res.setHeader('Vary', 'Origin');
  if (req.method !== 'GET') return reply(res, 405, { error: 'Use GET.' }, { Allow: 'GET' });

  try {
    const isolated = process.env.VISIONTECH_CATALOGUE_PUBLISHABLE_KEY !== undefined;
    if (!isolated && !publicDatabaseReady()) {
      throw new HttpError(503, 'CATALOGUE_CONFIGURATION', 'Catalogue connection is unavailable.');
    }
    if (imageId !== null) {
      if (!isolated) return await servePhoto(res, imageId);
      if (!validMediaId(imageId)) return reply(res, 404, { error: 'Image unavailable.' });
      // The edge function checks publication before and after reading private bytes.
      const photo = await stagedPhotograph(imageId);
      if (photo.status === 404 && photo.headers.get('x-visiontech-media') === 'unavailable') {
        return reply(res, 404, { error: 'Image unavailable.' });
      }
      if (!photo.ok || photo.headers.get('content-type') !== 'image/jpeg' || !photo.body) {
        throw new HttpError(503, 'STORAGE_UNAVAILABLE', 'Photograph temporarily unavailable.');
      }
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      return await pipeline(Readable.fromWeb(photo.body), res);
    }

    const read = isolated ? readCatalogueRows : sb;
    const rows = [];
    for (let offset = 0; ; offset += 100) {
      const page = await read('/rest/v1/products?select=id,model,category_id,record&is_visible=eq.true&order=model.asc&limit=100&offset=' + offset);
      if (!Array.isArray(page)) throw new HttpError(502, 'INVALID_CATALOGUE', 'Catalogue response is unavailable.');
      rows.push(...page);
      if (page.length < 100) break;
    }
    return reply(res, 200, { products: await attachPublishedMedia(rows, read) });
  } catch (error) {
    handleError(error, req, res);
  }
}
