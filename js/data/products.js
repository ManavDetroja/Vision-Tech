import { publicCollection } from './public-content.js';
import { registerPreviewPhotos } from './preview-media.js';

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
    if (!product.mediaIds?.length && !product.publishedMedia?.length) {
      registerPreviewPhotos(product, originals.get(product.model));
    }
  }
  return records;
}

export let catalogueUnavailable = false;
export const products = await publicCollection('products', localCatalogue, localCatalogue).catch(() => {
  catalogueUnavailable = true;
  return [];
});
