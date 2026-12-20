import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { prepareCatalogue, digest, displayPng } from '../package-catalogue.mjs';
import { serveSiteFile } from '../api/static-site.mjs';
import { config } from '../../vercel.mjs';
import { preparePhotos } from '../../scripts/prepare-catalogue-photos.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const source = JSON.parse(await readFile(join(root, 'js/data/products.json')));
const manifest = JSON.parse(await readFile(join(root, 'config/catalogue-release.json')));
const release = { ...manifest, approvals: [] }; // also exercise a complete withdrawal
const pinned = release.products[0];
const read = path => readFile(join(root, path));

test('photo preparation respects withdrawals, exact model decisions and existing bytes', async t => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'vt-derivatives-')));
  t.after(() => rm(dir, { recursive: true }));
  const run = approvals => preparePhotos(source, { ...release, approvals }, read, dir);
  const decisions = release.products.flatMap(p => p.gallery.map(sha256 => ({
    model: p.model, sha256, evidenceRef: 'fixture-only', uploaderRef: 'a', reviewerRef: 'b'
  })));
  assert.deepEqual(await run([]), { candidates: 39, approved: 0, models: 0, added: 0 });
  await assert.rejects(run([{ ...decisions[0], model: 'CP-E31Q' }]), /mismatch/);
  assert.deepEqual(await readdir(dir), []);
  assert.equal((await run(decisions.slice(0, 1))).added, 1);
  assert.deepEqual(await run(decisions), { candidates: 39, approved: 39, models: 18, added: 38 });
  assert.equal((await run(decisions)).added, 0);
  const fromDisk = path => readFile(join(dir, path.slice('assets/'.length)));
  const packaged = await prepareCatalogue(source, { ...release, approvals: decisions }, fromDisk);
  assert.equal(packaged.files.size, 39);
  assert.equal((await prepareCatalogue(source, release, fromDisk)).files.size, 0);
  const file = join(dir, 'catalogue-approved', decisions[0].sha256 + '.png');
  await writeFile(file, 'synthetic conflict');
  await assert.rejects(run(decisions), /differs/);
  assert.equal(await readFile(file, 'utf8'), 'synthetic conflict');
});

test('release pins 19 records, including all specifications, without archive or private fields', async () => {
  const result = await prepareCatalogue(source, release, async () => assert.fail('Unexpected file read'));
  const { products } = JSON.parse(result.json);
  assert.equal(products.length, 19);
  assert.equal(result.files.size, 0);
  assert.equal(new Set(products.map(p => p.model)).size, 19);
  assert.doesNotMatch(result.json, /imageAssets|imageDisplayApproval|asset[s]\/images|suppliedInformation|sb_secret_|sb_publishable_|reviewerRef|mediaIds/);
  for (const [i, p] of products.entries()) {
    for (const field of ['id', 'name', 'model', 'categoryId', 'subcategory', 'specifications']) {
      assert.deepEqual(p[field], source[i][field]);
    }
    assert.deepEqual(p.images, []);
  }
});

test('all 39 model-bound PNG derivatives are distinct, stripped and pinned', async () => {
  const result = await prepareCatalogue(source, release, read, true);
  assert.equal(result.files.size, 39);
  assert.deepEqual(JSON.parse(result.json).products.filter(p => !p.images.length).map(p => p.model), ['CP-E31Q']);
  for (const [hash, bytes] of result.files) {
    assert.equal(digest(bytes), hash);
    assert.deepEqual(displayPng(bytes), bytes);
  }
  const invalid = Buffer.from(result.files.values().next().value);
  invalid[40] ^= 1;
  assert.throws(() => displayPng(invalid));
  assert.throws(() => displayPng(Buffer.from('<svg/>')));
});

test('reject drift, duplicate or retired records, taxonomy errors and unsafe paths', async () => {
  await assert.rejects(prepareCatalogue(source.slice(1), release), /Incomplete/);
  const drift = structuredClone(source);
  drift[0].name += ' edited';
  await assert.rejects(prepareCatalogue(drift, release), /drift/);
  for (const change of [
    p => { p.model = 'CP-Z42Q'; p.id = 'cp-z42q'; },
    p => { p.categoryId = 'unknown'; },
    p => { p.galleryPaths[0] = p.imageAssets[0].path = '../outside.png'; },
    p => { p.galleryPaths[0] = p.imageAssets[0].path = 'assets/images/products/x/CP-E31Q.png'; },
    p => { p.model = 'CP-E31Q'; p.id = 'cp-e31q'; }
  ]) {
    const row = structuredClone(source[0]);
    change(row);
    const pin = { ...pinned, model: row.model, recordSha256: digest(JSON.stringify(row)) };
    await assert.rejects(prepareCatalogue([row], { ...release, products: [pin] }), /drift|gallery/);
  }
  await assert.rejects(prepareCatalogue([source[0], source[0]], { ...release, products: [pinned, pinned] }), /drift/);
});

test('simulated independent decisions release only the exact approved derivative and fail closed', async () => {
  const decision = { model: pinned.model, sha256: pinned.gallery[0], uploaderRef: 'fixture-a',
    reviewerRef: 'fixture-b', evidenceRef: 'fixture-only' };
  const bytes = displayPng(await read(source[0].galleryPaths[0]));
  const simulate = (changes, input) => prepareCatalogue(source, {
    ...release, approvals: [{ ...decision, ...changes }]
  }, input ?? (async path => {
    assert.equal(path, 'assets/catalogue-approved/' + decision.sha256 + '.png');
    return bytes;
  }));
  const result = await simulate({});
  assert.equal(result.files.size, 1);
  assert.deepEqual(JSON.parse(result.json).products[0].images, [decision.sha256]);
  assert.doesNotMatch(result.json, /fixture-/);
  await assert.rejects(simulate({ evidenceRef: '' }), /approval/);
  await assert.rejects(simulate({ reviewerRef: 'fixture-a' }), /approval/);
  await assert.rejects(simulate({ model: 'CP-E31Q' }), /mismatch/);
  await assert.rejects(simulate({ sha256: 'a'.repeat(64) }), /Unknown approval/);
  await assert.rejects(simulate({}, () => read(source[0].galleryPaths[1])), /digest/);
  assert.equal((await prepareCatalogue(source, release)).files.size, 0);
});

// Use the actual packaging command and static file handler. The tests never
// start an application API or read local credentials.
async function build(t, mode, coreFlag) {
  const dir = join(tmpdir(), 'vt-catalogue-test-' + randomUUID());
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(path|systemroot|windir|temp|tmp|home|userprofile)$/i.test(key)));
  if (coreFlag !== undefined) env.VISIONTECH_CORE_API = coreFlag;
  execFileSync(process.execPath, ['services/package-static-site.mjs', dir, mode],
    { cwd: root, env, stdio: 'pipe' });
  t.after(() => rm(dir, { recursive: true }));
  return realpath(dir);
}

test('owner release covers the pinned 39 derivatives only', async () => {
  const result = await prepareCatalogue(source, manifest, read);
  assert.equal(result.files.size,39);
  const products = JSON.parse(result.json).products;
  assert.equal(products.filter(p => p.images.length).length,18);
  assert.deepEqual(products.filter(p => !p.images.length).map(p=>p.model),['CP-E31Q']);
  const bad = structuredClone(manifest);
  bad.products[0].gallery[0]='f'.repeat(64);
  await assert.rejects(prepareCatalogue(source,bad,read),/approval/);
});

test('Vercel uses a literal build command and only opts into core for the exact flag', async t => {
  const definition = await readFile(join(root, 'vercel.mjs'), 'utf8');
  assert.match(definition, /^\s*buildCommand:\s*'node services\/package-static-site\.mjs dist --vercel',\s*$/m);
  assert.equal(config.buildCommand, 'node services/package-static-site.mjs dist --vercel');
  for (const flag of [undefined, 'true', 'enabled']) {
    const dir = await build(t, '--vercel', flag);
    const client = await readFile(join(dir, 'js/data/core-site.js'), 'utf8');
    assert.ok(client.includes(`export const coreSite = ${flag === 'enabled'};`));
    assert.equal((await readdir(join(dir, 'catalogue/images'))).length, 39);
    assert.equal(JSON.parse(await readFile(join(dir, 'catalogue/products.json'))).products.length, 19);
  }
});

test('Netlify branch builds publish only a complete fresh dist and keep the previous output on failure', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'vt-netlify-package-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  for (const path of ['package.json', 'services/package-static-site.mjs', 'services/package-catalogue.mjs',
    'config/catalogue-release.json', 'assets/catalogue-approved', 'js/data/categories.js',
    'js/data/products.json', 'js/data/core-site.js', 'index.html']) {
    await cp(join(root, path), join(cwd, path), { recursive: true });
  }
  for (const path of ['admin', 'css', 'assets/icons', 'assets/images/logo', 'assets/images/hero', 'assets/images/services']) {
    await mkdir(join(cwd, path), { recursive: true });
  }
  const run = (context = 'branch-deploy') => execFileSync(process.execPath,
    ['services/package-static-site.mjs', 'dist', '--core'], { cwd, stdio: 'pipe',
      env: { NETLIFY: 'true', CONTEXT: context, SYSTEMROOT: process.env.SYSTEMROOT } });
  const dist = join(cwd, 'dist');
  run();
  await writeFile(join(dist, 'withdrawn.png'), 'previous');
  assert.throws(() => run('dev'), /EEXIST/);
  run();
  assert.ok(!(await readdir(dist)).includes('withdrawn.png'));
  assert.equal((await readdir(join(dist, 'catalogue/images'))).length, 39);
  const before = await readFile(join(dist, 'index.html'));
  await writeFile(join(cwd, 'index.html'), 'incomplete');
  await rename(join(cwd, 'css'), join(cwd, 'missing-css'));
  assert.throws(() => run(), /ENOENT/);
  assert.deepEqual(await readFile(join(dist, 'index.html')), before);
  await rename(join(cwd, 'missing-css'), join(cwd, 'css'));
  await rename(dist, join(cwd, 'saved'));
  await writeFile(dist, 'protected');
  assert.throws(() => run(), /Refusing to replace/);
  assert.equal(await readFile(dist, 'utf8'), 'protected');
});

test('the public build excludes the archive and raw JSON, even when present locally', async t => {
  const dir = await build(t, '--static-catalogue');
  const names = (await readdir(dir, { recursive: true })).map(f => f.replaceAll('\\', '/'));
  assert.ok(!names.some(f => /^(assets\/images\/products|js\/data\/products.json|config\/|\.env|supabase\/)/.test(f)));
  assert.deepEqual((await readdir(join(dir, 'catalogue/images'))).sort(),
    manifest.approvals.map(a => a.sha256 + '.png').sort());
  const { products } = JSON.parse(await readFile(join(dir, 'catalogue/products.json')));
  assert.equal(products.length, 19);
  for (const f of names.filter(f => /\.(js|json|html)$/.test(f))) {
    assert.doesNotMatch(await readFile(join(dir, f), 'utf8'), /sb_(?:secret|publishable)_[\w-]+|-----BEGIN .*PRIVATE KEY|eyJ[\w-]+\.[\w-]+\.[\w-]+/);
  }
});

test('a hosted build cannot select the private local photo review option', () => {
  const dir = join(tmpdir(), 'vt-catalogue-forbidden-' + randomUUID());
  assert.throws(() => execFileSync(process.execPath, ['services/package-static-site.mjs', dir, '--review-photos'],
    { cwd: root, env: { TEMP: tmpdir(), TMP: tmpdir(), VERCEL: '1', SYSTEMROOT: process.env.SYSTEMROOT },
      stdio: 'pipe' }), /Private photo review requires/);
});

test('packaged static catalogue and gallery run without an API at the root and under a prefix', {
  skip: !process.env.VT_PLAYWRIGHT_MODULE && 'Set VT_PLAYWRIGHT_MODULE for Chromium',
  timeout: 120000
}, async t => {
  const site = await build(t, '--static-catalogue');
  const review = await build(t, '--core');
  const server = createServer((req, res) => {
    const local = req.url.startsWith('/Vision-Tech/');
    if (local) req.url = req.url.slice('/Vision-Tech'.length);
    serveSiteFile(req, res, local ? review : site).catch(() => res.destroy());
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const prefix = origin + '/Vision-Tech';
  for (const path of ['/.env', '/js/data/products.json', '/' + source[0].galleryPaths[0],
    '/catalogue/images/file.png', '/catalogue/manifest.json']) {
    assert.equal((await fetch(prefix + path)).status, 404);
  }
  const { chromium } = createRequire(import.meta.url)(process.env.VT_PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({ executablePath: process.env.VT_BROWSER_EXECUTABLE });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(7000);
  const unexpected = [];
  let reads = 0;
  page.on('pageerror', e => unexpected.push(e.name));
  await page.route('**/*', route => {
    const { origin: host, pathname } = new URL(route.request().url());
    if (host !== origin || pathname.includes('/api/')) {
      unexpected.push(pathname);
      return route.abort();
    }
    if (pathname.endsWith('/catalogue/products.json')) reads++;
    return route.continue();
  });
  for (const base of [origin, prefix]) {
    for (const width of [1440, 768, 390]) {
      const before = reads;
      await page.setViewportSize({ width, height: 960 });
      await page.goto(base + '/products.html');
      await page.waitForSelector('#product-search');
      const cards = page.locator('.product-card');
      assert.equal(await cards.count(), 19);
      const publicCount = new Set(manifest.approvals.map(a => a.model)).size;
      assert.equal(await page.locator('.photo-unavailable').count(), base === origin ? 19 - publicCount : 1);
      assert.ok(await page.locator('[data-model="CP-E31Q"] .photo-unavailable').isVisible());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      for (const image of await page.locator('[data-product-image]').all()) {
        await image.scrollIntoViewIfNeeded();
        await image.evaluate(i => i.decode());
      }
      for (const category of new Set(source.map(row => row.categoryId))) {
        await page.selectOption('#category-filter', category);
        assert.equal(await cards.count(), source.filter(p => p.categoryId === category).length);
      }
      await page.selectOption('#category-filter', 'ip-cameras');
      for (const name of ['Dome Cameras', 'Bullet Cameras']) {
        await page.selectOption('#subcategory-filter', name);
        assert.equal(await cards.count(), source.filter(p => p.subcategory === name && p.categoryId === 'ip-cameras').length);
      }
      await page.click('.clear-filters');
      await page.fill('#product-search', 'cp-e31q');
      assert.equal(await cards.count(), 1);
      assert.equal(reads, before + 1);
    }
  }
  let decoded = 0;
  for (const row of source) {
    await page.goto(prefix + '/product-details.html?model=' + row.model);
    await page.waitForSelector('.detail-model');
    assert.equal(await page.locator('.detail-model strong').innerText(), row.model);
    const link = await page.locator('.detail-enquiry-button').getAttribute('href');
    assert.equal(new URL(link, prefix).searchParams.get('model'), row.model);
    const paths = release.products.find(p => p.model === row.model).gallery;
    if (!paths.length) await page.waitForSelector('.detail-art .photo-unavailable');
    for (const [index, hash] of paths.entries()) {
      if (index) await page.locator('[data-gallery-thumbnail]').nth(index).click();
      const image = page.locator('[data-gallery-main]');
      assert.equal(await image.getAttribute('src'), prefix + '/catalogue/images/' + hash + '.png');
      await image.evaluate(i => i.decode());
      decoded++;
    }
  }
  assert.equal(decoded, 39);
  assert.deepEqual(unexpected, []);
  // Other site consumers must still use the same catalogue. Supply only
  // their independent service, business-settings and contact readiness fixtures.
  await page.route('**/api/public/services', r => r.fulfill({ json: { services: [] } }));
  await page.route('**/api/public/contact-settings', r => r.fulfill({ json: {} }));
  await page.route('**/api/health', r => r.fulfill({ json: { ready: false } }));
  await page.goto(prefix + '/index.html');
  await page.waitForFunction(() => document.querySelector('#featured-products')?.children.length > 0);
  assert.doesNotMatch(await page.locator('#featured-products').innerText(), /unavailable/i);
  await page.goto(prefix + '/services.html');
  await page.waitForSelector('#service-product-categories a');
  await page.goto(prefix + '/contact.html?type=product&model=CP-E31Q');
  await page.waitForFunction(() => document.querySelector('#contact-model')?.value === 'CP-E31Q');
  assert.equal(await page.locator('#contact-product-models option').count(), 19);
  await page.getByRole('button',{name:'Check enquiry details'}).waitFor();
  // Simulate a non-loopback HTTPS host without sending any network request
  // outside the machine. Exercise real packaged JS, integrity and SEO paths.
  const hosted = 'https://catalogue.invalid';
  await page.route(hosted + '/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (!path.startsWith('/Vision-Tech/') || path.includes('/api/')) {
      unexpected.push(path);
      return route.abort();
    }
    const local = await fetch(origin + path);
    return route.fulfill({ status: local.status, contentType: local.headers.get('content-type'),
      body: Buffer.from(await local.arrayBuffer()) });
  });
  await page.goto(hosted + '/Vision-Tech/product-details.html?model=' + pinned.model);
  const main = page.locator('[data-gallery-main]');
  await main.evaluate(i => i.decode());
  const expected = hosted + '/Vision-Tech/catalogue/images/' + pinned.gallery[0] + '.png';
  assert.equal(await main.getAttribute('src'), expected);
  assert.equal(JSON.parse(await page.locator('#product-structured-data').textContent()).image, expected);
  assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), page.url());
  assert.deepEqual(unexpected, []);
  await page.route('**/catalogue/images/*', route => route.fulfill({ status: 404 }));
  await page.goto(prefix + '/products.html');
  await page.waitForSelector('#product-search');
  await page.locator('[data-product-image]').evaluateAll(nodes => nodes.forEach(i => i.loading = 'eager'));
  await page.waitForFunction(() => document.querySelectorAll('.product-card .photo-unavailable').length === 19);
  assert.equal(await page.locator('.product-card').count(), 19);
  await page.route('**/catalogue/products.json', route => route.fulfill({ json: { version: 1, products: [] } }));
  await page.reload();
  await page.getByText('Retry catalogue').waitFor();
  await page.unroute('**/catalogue/products.json');
  await page.getByText('Retry catalogue').click();
  await page.waitForSelector('#product-search');
  assert.equal(await page.locator('.product-card').count(), 19);
  assert.deepEqual(unexpected, []);
});
