import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { enquiryEndpoint } from '../../js/data/contact-config.js';
import unavailable from '../../api/staging-unavailable.js';
import { readOnlyTransport } from './staging-enquiry.mjs';

test('staging preflight only sends zero-row reads, even if a rejected payload reaches the write path', async () => {
  const origin = 'https://fszrsispjxunckknphaw.supabase.co';
  const probe = origin + '/rest/v1/enquiries?select=id&limit=0';
  const requests = [];
  const guarded = readOnlyTransport(request => requests.push(request.method));
  guarded(probe, { redirect: 'error' });
  for (const [url, method, redirect = 'error'] of [
    [origin + '/rest/v1/rpc/submit_public_enquiry', 'POST'],
    [origin + '/rest/v1/enquiries?select=id', 'GET'],
    [probe, 'POST'], [probe, 'DELETE'], [probe, 'PATCH'], [probe, 'GET', 'follow'],
    [probe.replace(origin, 'https://unapproved.invalid'), 'GET']
  ]) {
    assert.throws(() => guarded(url, { method, redirect }), /Unsafe preflight request blocked/);
  }
  assert.deepEqual(requests, ['GET']);
});

test('enquiry destination is exact, secure and independent of the public catalogue host', () => {
  const site = new URL('https://website.invalid/contact.html');
  const path = '/api/enquiries';
  for (const invalid of ['', undefined, '//other.invalid/api/enquiries', 'https://other.invalid/api/enquiries',
    'https://website.invalid@other.invalid/api/enquiries', path + '?extra', path + '#fragment', '/api/health']) {
    assert.equal(enquiryEndpoint(invalid, site), null);
  }
  assert.equal(enquiryEndpoint(path, site).origin, site.origin);
  assert.equal(enquiryEndpoint(path, new URL('http://website.invalid')), null);
  assert.equal(enquiryEndpoint(path, new URL('https://example.github.io/Project/')), null);
  const companion = 'http://127.0.0.1:4175/api/enquiries';
  assert.equal(enquiryEndpoint(companion, site), null);
  assert.equal(enquiryEndpoint(companion, new URL('http://127.0.0.1:5500')).href, companion);
  assert.equal(enquiryEndpoint(path, new URL('http://127.0.0.1:5500')), null);
});

test('unconfigured Vercel fallback retains its machine code without a staging instruction', () => {
  const response = { setHeader() {}, end(text) { this.body = JSON.parse(text); } };
  unavailable({}, response);
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.code, 'STAGING_API_UNAVAILABLE');
  assert.doesNotMatch(response.body.error, /staging/i);
});

test('contact form checks readiness, preserves consent and retries ambiguous saves with one key', {
  skip: !process.env.VT_PLAYWRIGHT_MODULE, timeout: 45000
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'vt-enquiry-form-'));
  t.after(() => rm(dir, { recursive: true }));
  const bundle = join(dir, 'site');
  execFileSync(process.execPath, ['services/package-static-site.mjs', bundle, '--vercel'], {
    env: { ...process.env, VISIONTECH_CORE_API: 'enabled' }
  });
  const { chromium } = createRequire(import.meta.url)(process.env.VT_PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({ executablePath: process.env.VT_BROWSER_EXECUTABLE });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  const site = 'https://website.invalid';
  const failures = [], keys = [], probes = [];
  let health = 503, save = 503;
  const internal = { error: 'Private staging diagnostic — never show this' };
  page.on('pageerror', e => failures.push(e.name));
  page.on('console', msg => {
    if (msg.type() === 'error' && !msg.text().includes('Failed to load resource')) failures.push(msg.type());
  });
  await page.route('**/*', async route => {
    const r = route.request();
    const url = new URL(r.url());
    if (url.origin !== site) return route.abort();
    if (url.pathname === '/api/public/contact-settings') return route.fulfill({ json: {} });
    if (url.pathname === '/api/health') {
      probes.push([r.method(), r.postData(), url.search]);
      if (health === 'offline') return route.abort();
      if (health === 'html') return route.fulfill({ contentType: 'text/html', body: '{"ready":true}' });
      return route.fulfill({ status: health, json: health === 200 ? { ready: true } : internal });
    }
    if (url.pathname === '/api/enquiries') {
      keys.push(r.headers()['idempotency-key']);
      if (r.method() !== 'POST' || r.postDataJSON().consent !== true) failures.push('invalid submission');
      if (save === 'offline') return route.abort();
      if (save === 'invalid') return route.fulfill({ json: { accepted: true } });
      if (save !== 200) return route.fulfill({ status: save, json: internal });
      return route.fulfill({ json: { accepted: true, enquiryId: 'VT-RETRY', savedAt: '2026-01-01T00:00:00Z' } });
    }
    if (url.pathname.startsWith('/api/')) {
      failures.push(url.pathname);
      return route.abort();
    }
    return route.fulfill({ path: join(bundle, url.pathname) }).catch(() => route.abort());
  });

  await page.goto(site + '/contact.html');
  const submit = page.locator('#contact-submit');
  const retry = page.locator('#contact-retry');
  const form = page.locator('#contact-enquiry-form');
  const status = page.locator('#contact-form-status');
  await retry.waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await submit.textContent(), 'Check enquiry details');
  assert.match(await page.locator('#submission-availability').textContent(), /unavailable/);
  await page.fill('#contact-name', 'Synthetic Customer');
  await page.fill('#contact-phone', '2025550154');
  await page.selectOption('#contact-type', 'general');
  await page.fill('#contact-message', 'Isolated retry test without customer data.');
  await submit.click();
  assert.equal(await page.locator('#contact-consent').getAttribute('aria-invalid'), 'true');
  await page.check('#contact-consent');
  await submit.click();
  assert.match(await status.textContent(), /did not send/);
  for (health of ['offline', 'html']) {
    await retry.click();
    await retry.waitFor();
    assert.equal(await submit.textContent(), 'Check enquiry details');
  }
  assert.equal(keys.length, 0);
  health = 200;
  const reconnect = async () => {
    await retry.click();
    await page.getByRole('button', { name: 'Send enquiry' }).waitFor();
  };
  await reconnect();
  await page.uncheck('#contact-consent');
  await submit.click();
  assert.equal(await page.locator('#contact-consent').getAttribute('aria-invalid'), 'true');
  assert.equal(keys.length, 0);
  await page.check('#contact-consent');
  for (save of [503, 'offline', 'invalid']) {
    await submit.click();
    await retry.waitFor();
    assert.match(await status.textContent(), /could not confirm/);
    assert.equal(await page.inputValue('#contact-name'), 'Synthetic Customer');
    await reconnect();
  }
  save = 429;
  await submit.click();
  await page.getByText(/Too many requests/).waitFor();
  assert.doesNotMatch(await form.innerText(), /Private staging/);
  save = 200;
  await form.evaluate(f => { f.requestSubmit(); f.requestSubmit(); });
  await page.getByText('Your enquiry was saved. Reference VT-RETRY.').waitFor();
  assert.equal(await page.inputValue('#contact-name'), '');
  assert.equal(keys.length, 5);
  assert.equal(new Set(keys).size, 1);
  assert.match(keys[0], /^[0-9a-f-]{36}$/);
  assert.equal(probes.length, 7);
  assert.ok(probes.every(([method, body, query]) => method === 'GET' && body === null && !query));
  assert.deepEqual(failures, []);
});
