import { categories } from './categories.js';

const photos = new WeakMap();
const imageRoot = new URL('../../catalogue/images/', import.meta.url);

// Only validated snapshot objects can supply static media. API records and
// user input cannot redirect the gallery to a different host or archive path.
export function staticPhotos(product) {
  return photos.get(product);
}

export async function readSnapshot(snapshot) {
  const response = await fetch(new URL('../../catalogue/products.json', import.meta.url), {
    credentials: 'same-origin', redirect: 'error', integrity: snapshot.integrity,
    cache: 'no-cache', signal: AbortSignal.timeout(15000)
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw Error('Snapshot unavailable');
  }
  const data = await response.json();
  if (data.version !== 1 || !Array.isArray(data.products) || data.products.length !== snapshot.count) {
    throw Error('Invalid catalogue release');
  }
  const models = new Set();
  for (const product of data.products) {
    const { model, categoryId, images } = product;
    if (typeof model !== 'string' || !/^[A-Z0-9-]+$/.test(model) || models.has(model) ||
        product.id !== model.toLowerCase() || !categories.some(c => c.id === categoryId) ||
        !Array.isArray(images) || images.some(hash => typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash))) {
      throw Error('Invalid static product');
    }
    models.add(model);
    photos.set(product, Object.freeze(images.map(hash => new URL(hash + '.png', imageRoot).href)));
  }
  return data.products;
}
