import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { config } from '../api/config.mjs';
import products from '../../api/public/products.js';
import image from '../../api/public/product-images/[id].js';

test('public catalogue handlers work without admin configuration and gate private Storage', async t => {
  const saved = { ...config };
  t.after(() => Object.assign(config, saved));
  const requests = [];
  const selected = '53dd31a7-a853-4945-8a75-f647381ef893';
  const withheld = 'adaab8c6-a853-4945-8a75-f647381ef893';
  const bytes = Buffer.from('test bytes for transport integrity');
  const hash = createHash('sha256').update(bytes).digest('hex');
  const origin = 'https://manavdetroja.github.io';
  const row = { id: 'test', model: 'TEST', category_id: 'ip-cameras',
    record: { name: 'Fixture', pendingSource: 'private', mediaIds: [selected, withheld] } };
  let mediaUnavailable = false;
  const database = createServer((req, res) => {
    const u = new URL(req.url, 'http://fixture');
    requests.push({path: u.pathname, key: req.headers.apikey});
    res.setHeader('Content-Type', 'application/json');
    if (u.pathname.endsWith('/products')) {
      assert.equal(u.searchParams.get('is_visible'), 'eq.true');
      assert.equal(req.headers.apikey, 'public-fixture');
      res.end(JSON.stringify([row]));
    } else if (u.pathname.endsWith('/published_product_media')) {
      if (mediaUnavailable) return res.writeHead(503).end('{}');
      assert.equal(req.headers.apikey, 'public-fixture');
      res.end(JSON.stringify(u.searchParams.get('id') === 'eq.' + withheld ? [] : [{id: selected, model: 'TEST'}]));
    } else if (u.pathname.endsWith('/product_media')) {
      assert.equal(req.headers.apikey, 'private-fixture');
      res.end(JSON.stringify([{model: 'TEST', jpeg_sha: hash}]));
    } else if (u.pathname === '/storage/v1/object/visiontech-product-media/TEST/jpeg/' + hash) {
      assert.equal(req.headers.apikey, 'private-fixture');
      res.end(bytes);
    } else res.writeHead(404).end();
  });
  const server = createServer((req, res) => req.url.startsWith('/api/public/product-images/') ? image(req, res) : products(req, res));
  for (const s of [database, server]) {
    s.listen(0, '127.0.0.1');
    await once(s, 'listening');
    t.after(() => new Promise(resolve => s.close(resolve)));
  }
  Object.assign(config, {supabaseUrl: 'http://127.0.0.1:' + database.address().port,
    publishableKey: 'public-fixture', secretKey: '', appOrigin: '', rateSecret: ''});
  const root = 'http://127.0.0.1:' + server.address().port + '/api/public/';
  const response = await fetch(root + 'products', {headers: {Origin: origin}});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), origin);
  assert.equal(response.headers.get('access-control-allow-credentials'), null);
  const payload = await response.json();
  assert.deepEqual(payload.products, [{ id: 'test', model: 'TEST', categoryId: 'ip-cameras', name: 'Fixture',
    hasSelectedMedia: true, publishedMedia: [selected] }]);
  mediaUnavailable = true;
  const degraded = await fetch(root + 'products');
  assert.equal(degraded.status, 200);
  const degradedRows = (await degraded.json()).products;
  assert.equal(degradedRows[0].model, 'TEST');
  assert.equal(degradedRows[0].hasSelectedMedia, true);
  assert.deepEqual(degradedRows[0].publishedMedia, []);
  mediaUnavailable = false;
  const before = requests.length;
  assert.equal((await fetch(root + 'products', {method: 'POST'})).status, 405);
  assert.equal(requests.length, before);
  assert.equal((await fetch(root + 'product-images/' + withheld)).status, 404);
  assert.equal(requests.some(r => r.key === 'private-fixture'), false);
  config.secretKey = 'private-fixture';
  const photo = await fetch(root + 'product-images/' + selected);
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('content-type'), 'image/jpeg');
  assert.equal(photo.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), bytes);
});

test('only published content requests on the Vision-Tech Pages site use the Vercel host', async t => {
  const location = Object.getOwnPropertyDescriptor(globalThis, 'location');
  t.after(() => {
    if (location) Object.defineProperty(globalThis, 'location', location);
    else delete globalThis.location;
  });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push([url, options.credentials]);
    return Response.json({products: [], services: []});
  });
  for (const [page, expected] of [
    ['https://manavdetroja.github.io/Vision-Tech/products.html', 'https://vision-tech-chi.vercel.app'],
    ['https://manavdetroja.github.io/another-site/', ''],
    ['https://vision-tech-chi.vercel.app/products.html', '']
  ]) {
    globalThis.location = new URL(page);
    const {publicCollection} = await import('../../js/data/public-content.js?test=' + encodeURIComponent(page));
    assert.deepEqual(await publicCollection('products', assert.fail), []);
    assert.deepEqual(requests.pop(), [expected + '/api/public/products', 'same-origin']);
    assert.deepEqual(await publicCollection('services', assert.fail), []);
    assert.deepEqual(requests.pop(), [expected + '/api/public/services', 'same-origin']);
  }
});
