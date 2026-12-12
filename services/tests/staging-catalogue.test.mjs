import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import productsHandler from '../../api/public/products.js';
import imageHandler from '../../api/public/product-images/[id].js';
import { serveSiteFile } from '../api/static-site.mjs';
import { publishedImage } from '../../supabase/functions/published-product-image/index.js';
import { stagingRoutes } from '../../vercel.mjs';

test('catalogue uses the isolated public source with simulated Vercel Production settings', async t => {
  const key = 'sb_publishable_fixture';
  const id = '1ef40953-7267-473e-9391-73cf294604ca';
  // Local fixture only. No real catalogue record or rights decision is changed.
  const model = 'CP-UNR-104F1';
  const bytes = await readFile(new URL('../../assets/images/products/NVR/CP-UNR-104F1/CP-UNR-104F1_01.jpg', import.meta.url));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const upstream = 'https://fszrsispjxunckknphaw.supabase.co';
  const rows = [
    { id: 'a', model, category_id: 'nvr', record: { mediaIds: [id, id], internal: 'private' } },
    { id: 'b', model: 'B', category_id: 'ip-cameras', record: null }
  ];
  const edgeEnv = name => ({
    SUPABASE_URL:upstream, SUPABASE_PUBLISHABLE_KEYS:JSON.stringify({default:key}),
    SUPABASE_SECRET_KEYS:JSON.stringify({default:'sb_secret_fixture'})
  })[name];
  let visible = true, revokedDuringRead = false, corrupt = false, databaseDown = false;
  const fetchLocal = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const u = new URL(url);
    assert.equal(u.origin, upstream);
    assert.equal(options.redirect, 'error');
    const privateRead = u.pathname.endsWith('/product_media') || u.pathname.startsWith('/storage/');
    assert.equal(options.headers.apikey, privateRead ? 'sb_secret_fixture' : key);
    if (u.pathname.endsWith('/products')) {
      assert.equal(u.searchParams.get('is_visible'), 'eq.true');
      return databaseDown ? new Response(null,{status:503}) : Response.json(rows);
    }
    if (u.pathname.endsWith('/published_product_media')) return Response.json(visible ? [{id,model}] : []);
    if (u.pathname.endsWith('/product_media')) return Response.json([{jpeg_sha:hash,jpeg_bytes:bytes.length}]);
    if (u.pathname === '/storage/v1/object/visiontech-product-media/' + model + '/jpeg/' + hash) {
      if (revokedDuringRead) visible = false;
      return new Response(corrupt ? Buffer.alloc(bytes.length) : bytes);
    }
    assert.equal(u.pathname, '/functions/v1/published-product-image/' + id);
    return publishedImage(new Request(url), edgeEnv);
  });
  const old = process.env.VISIONTECH_CATALOGUE_PUBLISHABLE_KEY;
  const oldMode = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV = 'production';
  process.env.VISIONTECH_CATALOGUE_PUBLISHABLE_KEY = key;
  t.after(() => {
    for (const [name, value] of [['VISIONTECH_CATALOGUE_PUBLISHABLE_KEY',old],['VERCEL_ENV',oldMode]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  });
  const site = await realpath(new URL('../../', import.meta.url));
  const server = createServer((req, res) => {
    if (req.url === '/api/public/products') return productsHandler(req, res);
    if (req.url.startsWith('/api/public/product-images/')) return imageHandler(req, res);
    return serveSiteFile(req, res, site);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const root = 'http://127.0.0.1:' + server.address().port;
  const listUrl = root + '/api/public/products';
  const photoUrl = root + '/api/public/product-images/' + id;
  const {products} = await (await fetchLocal(listUrl)).json();
  assert.equal(products.length,2);
  assert.deepEqual(products[0].publishedMedia,[id]);
  assert.deepEqual(products[1].publishedMedia,[]);
  assert.equal(products[0].internal,undefined);
  const image = await fetchLocal(photoUrl);
  assert.equal(image.status,200);
  assert.equal(image.headers.get('content-type'),'image/jpeg');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), bytes);
  await t.test('browser loads the approved derivative and reuses the card across filters', {
    skip: !process.env.VT_PLAYWRIGHT_MODULE && 'Requires Playwright and Chromium'
  }, async () => {
    const { chromium } = createRequire(import.meta.url)(process.env.VT_PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({ executablePath: process.env.VT_BROWSER_EXECUTABLE });
    try {
      const page = await browser.newPage();
      await page.route('**/*', route => route.request().url().startsWith(root + '/') ? route.continue() : route.abort());
      const requests = [];
      page.on('request', request => requests.push(request.url()));
      await page.goto(root + '/products.html?category=invalid');
      await page.locator('#product-search').waitFor();
      assert.equal(await page.locator('.product-card').count(), 2);
      const img = page.locator('[data-product-image]').first();
      await img.evaluate(element => element.decode());
      assert.equal(await img.getAttribute('src'), '/api/public/product-images/' + id);
      await page.selectOption('#category-filter', 'ip-cameras');
      await page.selectOption('#category-filter', '');
      await img.evaluate(element => element.decode());
      assert.equal(requests.filter(url => url === listUrl).length, 1);
      assert.equal(requests.filter(url => url === photoUrl).length, 1);
      await page.goto(root + '/product-details.html?model=' + model);
      await page.locator('[data-gallery-main]').evaluate(element => element.decode());
      visible = false;
      await page.reload();
      await page.locator('.detail-art .photo-unavailable').waitFor();
      assert.equal(await page.locator('[data-gallery-main]').count(), 0);
      visible = true;
    } finally {
      await browser.close();
    }
  });
  corrupt = true;
  assert.equal((await fetchLocal(photoUrl)).status,503);
  corrupt = false;
  revokedDuringRead = true;
  assert.equal((await fetchLocal(photoUrl)).status,404);
  assert.equal((await fetchLocal(photoUrl)).status,404);
  databaseDown = true;
  assert.equal((await fetchLocal(listUrl)).status,502);
  process.env.VISIONTECH_CATALOGUE_PUBLISHABLE_KEY = 'sb_secret_invalid';
  assert.equal((await fetchLocal(listUrl)).status,503);
  assert.equal((await publishedImage(new Request(upstream+'/published-product-image/'+id,{method:'POST'}),edgeEnv)).status,405);
  const routes = stagingRoutes({VERCEL_ENV:'preview',VISIONTECH_CATALOGUE_PUBLISHABLE_KEY:key});
  assert.ok(routes.every(r => !r.source.includes('product-images')));
  assert.ok(routes.some(r => r.source === '/api/admin/:path*' && r.destination === '/api/staging-unavailable'));
});
