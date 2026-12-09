import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { registerPreviewPhotos } from '../../js/data/preview-media.js';
import { displayGalleryPaths, productImageMarkup, publicProductImagePath, bindProductImageFallbacks } from '../../js/components/product-image.js';

const records = JSON.parse(await readFile(new URL('../../js/data/products.json', import.meta.url)));
const local = new URL('http://localhost/');
const hosted = new URL('https://visiontech.example/');
const mediaId = '46cdfe23-b89d-4be5-9906-cc7f43bd36ef';

test('bundled galleries use distinct verified file bytes for their exact models', async () => {
  globalThis.location = local;
  const hashes = new Set();
  const missing = [];
  for (const product of records) {
    registerPreviewPhotos(product, product);
    const paths = displayGalleryPaths(product);
    if (!paths.length) missing.push(product.model);
    for (const path of paths) {
      const data = await readFile(new URL(path));
      const sha = createHash('sha256').update(data).digest('hex');
      assert.ok(!hashes.has(sha), 'duplicate image ' + product.model);
      assert.ok(data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a','hex')));
      hashes.add(sha);
    }
    assert.equal(publicProductImagePath(product), '');
  }
  assert.equal(records.length, 19);
  assert.equal(hashes.size, 39);
  assert.deepEqual(missing, ['CP-E31Q']);
});

test('only published identifiers render on the public site', () => {
  globalThis.location = hosted;
  const product = { ...records[0] };
  registerPreviewPhotos(product, product);
  assert.deepEqual(displayGalleryPaths(product), []);
  assert.match(productImageMarkup(product), /Product photograph unavailable/);
  product.publishedMedia = [mediaId, mediaId, '../private/photo'];
  assert.deepEqual(displayGalleryPaths(product), ['/api/public/product-images/' + mediaId]);
});

test('a selected published image takes precedence over a local preview', () => {
  globalThis.location = local;
  const product = { ...records[0], publishedMedia: [mediaId] };
  registerPreviewPhotos(product, records[0]);
  assert.deepEqual(displayGalleryPaths(product), ['/api/public/product-images/' + mediaId]);
});

test('card retries the next view then shows a labelled fallback, including private admin previews', () => {
  for (const alternates of [undefined, '["/second.png"]']) {
    const frame = {};
    let fail;
    const image = { dataset: {alternates}, complete: false, closest: () => frame,
      addEventListener: (name, cb) => { assert.equal(name, 'error'); fail = cb; },
      removeEventListener: (name, cb) => { assert.equal(name, 'error'); assert.equal(cb, fail); } };
    bindProductImageFallbacks({querySelectorAll: () => [image]});
    fail();
    if (alternates) { assert.equal(image.src, '/second.png'); fail(); }
    assert.match(frame.innerHTML, /Product photograph unavailable/);
    assert.doesNotMatch(frame.innerHTML, /<img/);
  }
});
