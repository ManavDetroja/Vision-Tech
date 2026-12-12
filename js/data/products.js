import { publicCollection } from './public-content.js';
import { registerPreviewPhotos } from './preview-media.js';
import { snapshot } from './catalogue-mode.js';
import { readSnapshot } from './static-catalogue.js';

async function localCatalogue(published) {
  let source;
  try {
    const response = await fetch(new URL('./products.json', import.meta.url));
    if (!response.ok) throw new Error('Local photo manifest unavailable.');
    source = await response.json();
  } catch (error) {
    if (published) return published;
    throw error;
  }
  const records = published ?? source;
  const originals = new Map(source.map(row => [row.model, row]));
  for (const product of records) {
    // Explicit media selections always go through the published delivery route.
    if (!product.hasSelectedMedia && !product.mediaIds?.length && !product.publishedMedia?.length) {
      registerPreviewPhotos(product, originals.get(product.model));
    }
  }
  return records;
}

export let catalogueUnavailable = false;
// Never cross over to the other source on failure. Old content may be withdrawn.
const collection = snapshot ? readSnapshot(snapshot) : publicCollection('products', localCatalogue, localCatalogue);
export const products = await collection.catch(error => {
  const reason = /^(HTTP_[0-9]{3}|EXPECTED_JSON)$/.test(error.message) ? error.message : 'REQUEST_OR_RESPONSE_ERROR';
  console.warn('[catalogue]', snapshot ? 'static release' : 'GET /api/public/products', reason);
  catalogueUnavailable = true;
  return [];
});
