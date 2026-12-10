import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { initializeHeroMotion } from '../../js/features/home.js';

const root = new URL('../../', import.meta.url);
const logoPath = 'assets/images/logo/visiontech-vt-logo.png';
const html = await readFile(new URL('index.html', root), 'utf8');
const logo = await readFile(new URL(logoPath, root));
const hero = html.match(/<section class="hero"[^>]*>[\s\S]*?<\/section>/)[0];

test('hero is present without JavaScript and uses the exact original logo', async () => {
  assert.deepEqual(logo, await readFile(new URL('visiontech_vt_logo_transparent.png', root)));
  assert.equal(createHash('sha256').update(logo).digest('hex'), 'fc68b1dd87a1fb8017d1a69573a69bbc09e771d9c72af954b219bcfd477e93c5');
  assert.deepEqual([logo.readUInt32BE(16), logo.readUInt32BE(20)], [1260, 983]);
  assert.match(hero, /class="logo-face" src="assets\/images\/logo\/visiontech-vt-logo.png"/);
  assert.ok(hero.indexOf('class="hero-actions"') < hero.indexOf('data-logo-stage'));
  assert.doesNotMatch(hero, /security-entrance|<canvas|<video/);
});

test('motion respects system preference, explicit pause, offscreen and hidden-tab states', t => {
  const preference = Object.assign(new EventTarget(), {matches: false});
  const button = Object.assign(new EventTarget(), {dataset: {}, setAttribute(k, v) { this[k] = v; }});
  const stage = {dataset: {}, querySelector: () => button};
  const doc = Object.assign(new EventTarget(), {hidden: false});
  let intersect;
  t.mock.method(globalThis, 'fetch', () => { throw Error('Unexpected network access'); });
  globalThis.document = doc;
  globalThis.window = {CSS: {supports: () => true}, matchMedia: () => preference,
    IntersectionObserver: class { constructor(cb) { intersect = cb; } observe(el) { assert.equal(el, stage); } }};
  t.after(() => { delete globalThis.document; delete globalThis.window; delete globalThis.IntersectionObserver; });
  globalThis.IntersectionObserver = window.IntersectionObserver;
  initializeHeroMotion(stage);
  assert.equal(stage.dataset.motion, 'paused');
  intersect([{isIntersecting: true}]);
  assert.equal(stage.dataset.motion, 'running');
  button.dispatchEvent(new Event('click'));
  assert.equal(button['aria-label'], 'Play logo animation');
  intersect([{isIntersecting: false}]);
  intersect([{isIntersecting: true}]);
  assert.equal(stage.dataset.motion, 'paused');
  button.dispatchEvent(new Event('click'));
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(stage.dataset.motion, 'paused');
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(stage.dataset.motion, 'running');
  preference.matches = true;
  preference.dispatchEvent(new Event('change'));
  assert.equal(button.hidden, true);
  assert.equal(stage.dataset.motion, 'paused');
});

test('CP-E31Q has no active duplicate mapping and keeps its product record', async () => {
  const rows = JSON.parse(await readFile(new URL('js/data/products.json', root)));
  const product = rows.find(p => p.model === 'CP-E31Q');
  assert.equal(product.id, 'cp-e31q');
  assert.equal(product.image.localPath, null);
  assert.equal(product.imagePath, null);
  assert.deepEqual(product.galleryPaths, []);
  assert.deepEqual(product.imageAssets, []);
  assert.equal(product.imageModelMatchVerified, false);
});

// Render just the hero with its source styles and logo. The fixture cannot load sites or APIs.
test('isolated logo render across widths, themes and motion preferences', {
  skip: !process.env.VT_PLAYWRIGHT_MODULE && 'An isolated Chromium test renderer is required.'
}, async t => {
  const {chromium} = createRequire(import.meta.url)(process.env.VT_PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({headless: true, executablePath: process.env.VT_BROWSER_EXECUTABLE});
  t.after(() => browser.close());
  const context = await browser.newContext({offline: true, reducedMotion: 'no-preference'});
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
  page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
  const logoURL = 'data:image/png;base64,' + logo.toString('base64');
  const sheets = await Promise.all([...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)]
    .map(match => readFile(new URL(match[1], root), 'utf8')));
  const styles = sheets.join('\n').replaceAll('../' + logoPath, logoURL);
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">' +
    '<style>' + styles + '</style><main>' + hero.replaceAll(logoPath, logoURL) + '</main>');
  await page.locator('.logo-face').evaluate(img => img.decode());
  assert.equal(await page.locator('.logo-motion-control').isHidden(), true);
  await page.locator('.logo-stage').evaluate(initializeHeroMotion);
  await page.waitForFunction(() => document.querySelector('.logo-stage').dataset.motion === 'running');

  for (const width of [390, 1366]) {
    await page.setViewportSize({width, height: 900});
    const initial = await page.locator('.logo-sculpture').evaluate(el => getComputedStyle(el).transform);
    await page.waitForFunction(previous => getComputedStyle(document.querySelector('.logo-sculpture')).transform !== previous, initial);
  }

  for (const width of [320, 360, 375, 390, 412, 430, 768, 1024, 1366, 1920]) {
    await page.setViewportSize({width, height: 900});
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
      const result = await page.evaluate(() => {
        const rect = s => document.querySelector(s).getBoundingClientRect();
        const stage = rect('.logo-stage'), actions = rect('.hero-actions');
        const face = document.querySelector('.logo-face'), sculpture = face.parentElement;
        const animations = document.getAnimations().filter(a => a instanceof CSSAnimation);
        const pose = animations.find(a => a.animationName === 'vt-logo-float');
        const matrices = [], within = [];
        for (const time of [0, 2250, 4500, 6750, 9000]) {
          pose.pause();
          pose.currentTime = time;
          matrices.push(getComputedStyle(sculpture).transform);
          const f = rect('.logo-face');
          within.push(f.left >= stage.left && f.right <= stage.right && f.top >= stage.top && f.bottom <= stage.bottom);
        }
        return {within, distinctPoses: new Set(matrices).size, overflow: document.documentElement.scrollWidth > innerWidth,
          stagesBelow: stage.top >= actions.bottom, sideBySide: stage.left >= rect('.hero-copy').right - 1,
          aspect: face.offsetWidth / face.offsetHeight, decoded: face.naturalWidth === 1260,
          illumination: getComputedStyle(document.querySelector('.logo-stage')).getPropertyValue('--stage-light').trim(),
          depths: [...document.querySelectorAll('.logo-side')].map(n => new DOMMatrixReadOnly(getComputedStyle(n).transform).m43),
          animations: animations.map(a => a.animationName).sort()};
      });
      assert.equal(result.illumination, theme === 'dark' ? '#509de2' : '#71bafb');
      assert.equal(result.overflow, false, width + ' ' + theme);
      assert.ok(result.within.every(Boolean) && result.decoded);
      assert.ok(width <= 720 ? result.stagesBelow : result.sideBySide);
      assert.ok(Math.abs(result.aspect - 1260 / 983) < .015);
      assert.equal(result.distinctPoses, 5);
      assert.equal(new Set(result.depths).size, 5);
      assert.ok(result.depths.every(z => z < 0));
      assert.deepEqual(result.animations, ['vt-logo-float','vt-logo-reflection','vt-stage-light','vt-stage-orbit']);
      if (width === 1366 || width === 390) {
        // Compare the optical effect with every animated layer at the same instant.
        await page.evaluate(() => {
          for (const animation of document.getAnimations()) {
            if (animation instanceof CSSAnimation) { animation.pause(); animation.currentTime = 1400; }
            else animation.finish();
          }
        });
        const panel = page.locator('.logo-stage');
        const extruded = await panel.screenshot();
        await page.locator('.logo-side').evaluateAll(layers => layers.forEach(el => { el.style.visibility = 'hidden'; }));
        const flat = await panel.screenshot();
        await page.locator('.logo-side').evaluateAll(layers => layers.forEach(el => el.style.removeProperty('visibility')));
        assert.ok(!extruded.equals(flat), 'Depth layers must change rendered pixels at ' + width + ' ' + theme);
        if (process.env.VT_HERO_RENDER_OUTPUT) {
          await writeFile(join(process.env.VT_HERO_RENDER_OUTPUT, 'hero-' + width + '-' + theme + '.png'),
            await page.locator('.hero').screenshot());
        }
      }
    }
  }
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.waitForFunction(() => document.querySelector('.logo-motion-control').hidden);
  assert.equal(await page.evaluate(() => document.getAnimations().filter(a => a instanceof CSSAnimation).length), 0);
  assert.equal(await page.locator('.logo-face').isVisible(), true);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
});
