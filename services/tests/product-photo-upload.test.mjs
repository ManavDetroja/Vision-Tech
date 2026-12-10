// Synthetic 24 × 16 Pillow images. No production credentials, records or network dependencies.
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { after, before, test } from 'node:test';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { crc32, deflateSync } from 'node:zlib';
import { createApiServer } from '../admin-api.mjs';
import { config } from '../api/config.mjs';
import { sessions } from '../api/session-store.mjs';

const images = {
  JPEG: Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQABgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAQG/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AhwDcpgAH/9k=', 'base64'),
  PNG: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAAHElEQVR42mNkYGhgoAZgYqASGDVo1KBRg0aqQQCULgCgOb5g4AAAAABJRU5ErkJggg==', 'base64'),
  WEBP: Buffer.from('UklGRkIAAABXRUJQVlA4IDYAAACwAgCdASoYABAAPm0skUWkIqGYBABABsSgC7AC0kAA/vpoq/+hJ//xNn/9Js+EVjCaSURYAAA=', 'base64'),
  GIF: Buffer.from('R0lGODdhGAAQAIEAAAAAgAAAAAAAAAAAACwAAAAAGAAQAEAIIgABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatxoMCAAOw==', 'base64'),
  ANIMATED: Buffer.from('UklGRsAAAABXRUJQVlA4WAoAAAACAAAAFwAADwAAQU5JTQYAAAAAAAAAAABBTk1GUgAAAAAAAAAAABcAAA8AAGQAAAJWUDggOgAAALACAJ0BKhgAEAA+bSySRaQioZgEAEAGxKALsALbEAD++mir/6En//E2f/0mz4RWMJpJ0f/F9dJgAABBTk1GOgAAAAAAAAAAABcAAA8AAGQAAABWUDggIgAAAPQBAJ0BKhgAEAAuTTabTYAABMS0gAB7KAD+/PT3/5tYAAA=', 'base64'),
};
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const model = 'VT-PHOTO-FIXTURE';
const uploadPath = '/api/admin/products/images';
const assetPath = '/storage/v1/object/visiontech-product-media/';
const userId = randomUUID();
const objects = new Map(), media = new Map();
let role = 'ADMIN', failStorage = false, writes = 0, cookie, base;
let apiServer, upstream;

async function provider(req, res) {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  const send = (data, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  };
  if (pathname === '/auth/v1/user') return send({ id: userId });
  if (pathname === '/rest/v1/profiles') return send([{ id:userId, role, account_state:'ACTIVE' }]);
  if (pathname.startsWith(assetPath)) {
    assert.equal(req.headers.apikey, config.secretKey);
    if (failStorage) return send({}, 503);
    const key = pathname.slice(assetPath.length);
    if (req.method === 'POST') {
      writes++;
      assert.equal(req.headers['x-upsert'], 'false');
      if (objects.has(key)) return send({}, 409);
      objects.set(key, { bytes, type:req.headers['content-type'] });
      return send({}, 201);
    }
    const object = objects.get(key);
    if (!object) return send({}, 404);
    res.writeHead(200, { 'Content-Type':object.type });
    return res.end(object.bytes);
  }
  if (pathname === '/rest/v1/product_media') {
    if (req.method === 'POST') {
      assert.equal(req.headers.apikey, config.secretKey);
      assert.equal(searchParams.get('on_conflict'), 'model,original_sha');
      assert.match(req.headers.prefer, /ignore-duplicates/);
      const row = JSON.parse(bytes);
      assert.equal(row.uploaded_by, userId);
      assert.equal(row.approved, undefined);
      const key = row.model + '/' + row.original_sha;
      if (!media.has(key)) media.set(key, { ...row, id:randomUUID(), approved:false });
      return send(null, 201);
    }
    const rows = [...media.values()].filter(row => ['id','model','original_sha'].every(
      k => !searchParams.has(k) || searchParams.get(k) === 'eq.' + row[k]));
    return send(rows);
  }
  if (pathname === '/rest/v1/published_product_media' || pathname === '/rest/v1/products' ||
      pathname === '/rest/v1/admin_activity') return send([]);
  if (pathname === '/rest/v1/admin_notifications') {
    res.setHeader('Content-Range','*/0');
    return send([]);
  }
  return send({},404);
}

async function listen(server) {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return 'http://127.0.0.1:' + server.address().port;
}
before(async () => {
  upstream = createServer((req,res) => provider(req,res).catch(err => { res.destroy(err); }));
  Object.assign(config, { supabaseUrl:await listen(upstream), publishableKey:'local-public',
    secretKey:'local-private', rateSecret:'local-only-'.repeat(4), production:false, resendKey:'' });
  apiServer = createApiServer(async (req,res) => {
    if (!/^\/(?:admin\/products\.html|(?:css|js)\/[a-zA-Z0-9_/-]+\.(?:css|js))$/.test(req.url)) return false;
    const file = await readFile(new URL('../..' + req.url, import.meta.url));
    res.writeHead(200,{'Content-Type':req.url.endsWith('.html')?'text/html':req.url.endsWith('.css')?'text/css':'text/javascript'});
    res.end(file);
    return true;
  });
  base = config.appOrigin = await listen(apiServer);
  cookie = 'vt_admin_session=' + sessions.create({ userId, accessToken:'local-fixture', expiresAt:Date.now()/1000+3600 });
});
after(async () => {
  for (const server of [apiServer, upstream]) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

function upload(type, bytes, options = {}) {
  return fetch(base + uploadPath, { method:'POST', headers:{
    Origin:base, Cookie:cookie, 'Content-Type':'application/json', ...options.headers
  }, body: JSON.stringify({ model, type, bytes:bytes.toString('base64'), pendingReview:true, ...options.body }) });
}

for (const format of ['JPEG','PNG','WEBP']) {
  test(format + ' preserves original bytes, registers a private JPEG preview and supports retry', async () => {
    const type = 'image/' + format.toLowerCase(), bytes = images[format];
    const response = await upload(type,bytes);
    assert.equal(response.status,201);
    const { asset } = await response.json();
    const record = media.get(model + '/' + sha(bytes));
    assert.equal(asset.id, record.id);
    assert.equal(record.original_type,type);
    assert.equal(record.original_bytes,bytes.length);
    assert.deepEqual([record.width,record.height,record.approved],[24,16,false]);
    assert.deepEqual(objects.get(model+'/original/'+record.original_sha),{bytes,type});
    const preview = await fetch(base+uploadPath+'/'+asset.id,{headers:{Cookie:cookie}});
    assert.equal(preview.status,200);
    assert.equal(preview.headers.get('content-type'),'image/jpeg');
    const jpeg = Buffer.from(await preview.arrayBuffer());
    assert.equal(jpeg.readUInt16BE(0),0xffd8);
    assert.equal(jpeg.readUInt16BE(jpeg.length-2),0xffd9);
    assert.equal(sha(jpeg), record.jpeg_sha);
    assert.equal(jpeg.length, record.jpeg_bytes);
    assert.equal((await fetch(base+'/api/public/product-images/'+asset.id)).status,404);
    const retry = await upload(type,bytes);
    assert.equal((await retry.json()).asset.id,asset.id);
  });
}
const largeDimensions = Buffer.from(images.PNG);
largeDimensions.writeUInt32BE(4000,16);
largeDimensions.writeUInt32BE(4000,20);
largeDimensions.writeUInt32BE(crc32(largeDimensions.subarray(12,29)),29);

test('a wide PNG is resized proportionally while its original is preserved', async () => {
  function chunk(name, data) {
    const payload = Buffer.concat([Buffer.from(name),data]);
    const length = Buffer.alloc(4), crc = Buffer.alloc(4);
    length.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(payload));
    return Buffer.concat([length,payload,crc]);
  }
  const width = 2048, height = 1024;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width); header.writeUInt32BE(height,4); header[8] = 8;
  const bytes = Buffer.concat([images.PNG.subarray(0,8),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.alloc((1+width)*height))),chunk('IEND',Buffer.alloc(0))]);
  assert.equal((await upload('image/png',bytes)).status,201);
  const row = media.get(model+'/'+sha(bytes));
  assert.deepEqual([row.width,row.height],[1800,900]);
  assert.deepEqual(objects.get(model+'/original/'+row.original_sha).bytes,bytes);
});
for (const [name,type,bytes,status,message,body] of [
  ['truncated JPEG','image/jpeg',images.JPEG.subarray(0,120),422,/damaged, incomplete/],
  ['corrupt PNG','image/png',images.PNG.subarray(0,40),422,/damaged, incomplete/],
  ['corrupt WebP','image/webp',images.WEBP.subarray(0,25),422,/damaged, incomplete/],
  ['GIF','image/gif',images.GIF,415,/JPEG, PNG or WebP/],
  ['wrong MIME','image/jpeg',images.PNG,422,/contents do not match/],
  ['spoofed JPEG','image/jpeg',images.GIF,422,/not a JPEG, PNG or WebP/],
  ['empty file','image/png',Buffer.alloc(0),422,/empty/],
  ['4 MiB plus one','image/png',Buffer.alloc(4194305),422,/4 MiB/],
  ['over 12 MP','image/png',largeDimensions,422,/12 megapixels/],
  ['animated WebP','image/webp',images.ANIMATED,422,/single-frame/],
  ['invalid base64','image/png',images.PNG,422,/incorrectly encoded/,{bytes:'@@AA'}],
  ['missing model confirmation','image/png',images.PNG,422,/Confirm the exact model/,{pendingReview:false}]
]) {
  test(name+' is rejected before Storage', async () => {
    const before = writes;
    const res = await upload(type,bytes,{body});
    assert.equal(res.status,status);
    assert.match((await res.json()).error,message);
    assert.equal(writes,before);
  });
}
for (const [name, executable] of [
  ['missing processor', 'visiontech-no-such-test-processor'],
  ['misconfigured executable that starts and exits nonzero', process.execPath]
]) {
  test(name+' returns 503 before Storage', async () => {
    const previous = process.env.VISIONTECH_PYTHON, before = writes;
    process.env.VISIONTECH_PYTHON = executable;
    try {
      const result = await upload('image/png',images.PNG);
      assert.equal(result.status,503);
      assert.match((await result.json()).error,/image processor is unavailable/i);
      assert.equal(writes,before);
    } finally {
      if(previous === undefined) delete process.env.VISIONTECH_PYTHON;
      else process.env.VISIONTECH_PYTHON = previous;
    }
  });
}
test('Storage refusal is separate from decode errors', async () => {
  failStorage = true;
  try {
    const result = await upload('image/png',images.PNG);
    assert.equal(result.status,503);
    assert.match((await result.json()).error,/preserve the photograph/);
  } finally { failStorage = false; }
});
test('anonymous, cross-origin and STAFF uploads are denied before writing', async () => {
  const before = writes;
  assert.equal((await upload('image/png',images.PNG,{headers:{Cookie:''}})).status,401);
  assert.equal((await upload('image/png',images.PNG,{headers:{Origin:'https://untrusted.invalid'}})).status,403);
  role = 'STAFF';
  try { assert.equal((await upload('image/png',images.PNG)).status,403); }
  finally { role = 'ADMIN'; }
  assert.equal(writes,before);
});

test('browser file picker sends original JPEG, PNG and WebP through the admin API', {
  skip: !process.env.VT_PLAYWRIGHT_MODULE && 'Set VT_PLAYWRIGHT_MODULE to a local playwright-core installation.'
}, async () => {
  const { chromium } = createRequire(import.meta.url)(process.env.VT_PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({ executablePath:process.env.VT_BROWSER_EXECUTABLE, headless:true });
  try {
    const context = await browser.newContext();
    await context.addCookies([{name:'vt_admin_session',value:cookie.split('=')[1],url:base,httpOnly:true}]);
    await context.route('**/*', route => new URL(route.request().url()).origin===base ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(base+'/admin/products.html');
    await page.locator('[data-add]').click();
    await page.locator('input[name=model]').fill('VT-BROWSER-FIXTURE');
    await page.locator('input[name=rights]').check();
    for(const format of ['JPEG','PNG','WEBP']) {
      const type='image/'+format.toLowerCase(), bytes=images[format];
      await page.locator('input[name=photo]').setInputFiles({ name:'fixture.'+format.toLowerCase(), mimeType:type, buffer:bytes });
      const [response] = await Promise.all([page.waitForResponse(r=>r.url()===base+uploadPath && r.request().method()==='POST'),
        page.locator('[data-upload]').click()]);
      assert.equal(response.status(),201);
      const form = response.request().postDataJSON();
      assert.deepEqual(Buffer.from(form.bytes,'base64'),bytes);
      assert.equal(form.type,type);
      assert.deepEqual(objects.get('VT-BROWSER-FIXTURE/original/'+sha(bytes)),{bytes,type});
      const id=(await response.json()).asset.id;
      const preview=page.locator('dialog img[src$="'+id+'"]');
      await preview.evaluate(img=>img.decode());
      assert.equal(await preview.evaluate(img=>img.naturalWidth),24);
    }
    await page.locator('input[name=photo]').setInputFiles({ name:'fixture.gif', mimeType:'image/gif', buffer:images.GIF });
    const previousWrites = writes;
    await page.locator('[data-upload]').click();
    assert.match(await page.locator('dialog [role=alert]').innerText(),/Choose a JPEG, PNG or WebP/);
    assert.equal(writes,previousWrites);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
});
