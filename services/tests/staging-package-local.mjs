// Exercise the packaged host on an ephemeral loopback port with the mail worker disabled.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.argv.includes('--fixture')) assert.match(process.env.SUPABASE_URL || '', /^http:\/\/127\.0\.0\.1:\d+$/);
else assert.equal(process.env.SUPABASE_URL?.replace(/\/$/,''),'https://fszrsispjxunckknphaw.supabase.co');
const temporary = await mkdtemp(join(tmpdir(),'vt-reviewed-static-'));
const site=join(temporary,'site');
let upstream;
const ingress = randomBytes(32).toString('base64url');
const previewCookie = randomBytes(16).toString('hex');
// Fixed loopback destination only. Mirror the edge replacing the ingress header.
const proxy = createServer((req,res) => {
  if (!upstream) { res.writeHead(503).end(); return; }
  if (!(req.headers.cookie || '').split('; ').includes('preview_fixture=' + previewCookie)) {
    res.writeHead(302, { Location: '/fixture-sign-in' }).end();
    return;
  }
  const forwarded = request({hostname:'127.0.0.1',port:upstream,method:req.method,path:req.url,
    headers:{...req.headers,'x-visiontech-ingress':ingress}}, incoming => {
    res.writeHead(incoming.statusCode,incoming.headers);
    incoming.pipe(res);
  });
  forwarded.on('error',()=>res.destroy());
  req.pipe(forwarded);
});
try {
proxy.listen(0,'127.0.0.1'); await once(proxy,'listening');
const origin='http://127.0.0.1:'+proxy.address().port;
execFileSync(process.execPath,[fileURLToPath(new URL('../package-static-site.mjs',import.meta.url)),site]);
Object.assign(process.env,{STAGING_SITE_DIRECTORY:site,STAGING_LOOPBACK_TEST:'1',PORT:'0',
  APP_ORIGIN:origin,STAGING_PRODUCT_EDITOR_ENABLED:'false',NOTIFICATION_WORKER_ENABLED:'false'});
process.env.STAGING_INGRESS_SECRET = ingress;
process.env.STAGING_MAIL_APPROVED = 'false';
const { server }=await import('../staging-host.mjs');
try {
  if (!server.listening) await once(server,'listening');
  assert.equal(server.address().address,'127.0.0.1');
  const base='http://127.0.0.1:'+server.address().port;
  upstream = server.address().port;
  const headers = { 'x-visiontech-ingress': ingress };
  assert.equal((await fetch(base+'/healthz')).status,200);
  for (const supplied of [{}, {'x-visiontech-ingress':'incorrect'}]) {
    assert.equal((await fetch(base+'/api/auth/session',{headers:supplied})).status,403);
  }
  for (const path of ['/api/enquiries','/api/enquiries/code','/api/auth/password-reset','/api/admin/staff/invite',
    '/api/admin/email-outbox/00000000-0000-4000-8000-000000000001/retry']) {
    assert.equal((await fetch(base+path,{method:'POST',headers})).status,503);
  }
  console.log('PASS upstream access checks, paused admission and four paused mail operations');
  for(const [path,expected] of [['/api/health',200],['/admin/index.html',200],['/api/auth/session',401],
    ['/api/admin/enquiries',401],['/api/admin/products',503],['/api/public/services',200],
    ['/api/public/contact-settings',200],['/api/public/products',200]]) {
    const res=await fetch(base+path,{redirect:'error',headers});
    assert.equal(res.status,expected,path);
    if(path.startsWith('/api/')) {
      assert.match(res.headers.get('Content-Type'),/application\/json/);
      const body=await res.json();
      if(path==='/api/health') {
        assert.equal(body.databaseReachable,true);
        assert.equal(body.enquiriesEnabled,false);
      }
      if(path==='/api/public/products') assert.equal(body.products.length,19);
    }
    console.log('PASS',path,expected);
  }
  if (process.argv.includes('--fixture') && process.env.VT_PLAYWRIGHT_MODULE) {
    const { chromium } = createRequire(import.meta.url)(process.env.VT_PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({executablePath:process.env.VT_BROWSER_EXECUTABLE});
    try {
      const page = await browser.newPage({serviceWorkers:'block'});
      await page.route('**/*',r=>new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
      assert.equal((await page.request.get(origin+'/api/public/products',{maxRedirects:0})).status(),302);
      await page.context().addCookies([{name:'preview_fixture', value:previewCookie, url:origin, httpOnly:true}]);
      for (const [file, endpoint] of [['products','products'],['services','services'],['contact','contact-settings']]) {
        const response = page.waitForResponse(origin+'/api/public/'+endpoint, {timeout:5000});
        await page.goto(origin+'/'+file+'.html');
        assert.equal((await response).status(),200,endpoint+' should carry the Preview cookie');
      }
      await page.locator('#contact-name').fill('Preview Fixture');
      await page.locator('#contact-email').fill('preview@example.invalid');
      await page.locator('#contact-phone').fill('9876543210');
      await page.locator('#contact-type').selectOption('general');
      await page.locator('#contact-message').fill('Synthetic enquiry for the local Preview cookie check.');
      await page.locator('#contact-consent').check();
      let submissions = 0;
      page.on('request',r=>{ if (r.url()===origin+'/api/enquiries') submissions++; });
      await page.locator('#contact-submit').click();
      await page.getByText(/This check did not send an enquiry/).waitFor({timeout:5000});
      assert.equal(submissions,0);
      console.log('PASS protected public reads and validation without posting to a paused API');
      await page.goto(origin+'/admin/index.html');
      await page.locator('#admin-email').fill(process.env.VT_FIXTURE_EMAIL);
      await page.locator('#admin-password').fill(process.env.VT_FIXTURE_PASSWORD);
      await page.getByRole('button',{name:'Sign in',exact:true}).click();
      await page.getByRole('heading',{name:'Dashboard overview'}).waitFor();
      await page.reload();
      await page.getByRole('heading',{name:'Dashboard overview'}).waitFor();
      const cookie = (await page.context().cookies(origin+'/api/auth/session')).find(c=>c.name==='vt_admin_session');
      assert.ok(cookie?.httpOnly && cookie.path==='/api' && cookie.sameSite==='Strict');
      const denied = await page.request.post(origin+'/api/auth/logout',{headers:{Origin:'https://unrelated.invalid'},data:{}});
      assert.equal(denied.status(),403);
      assert.equal((await page.request.get(origin+'/api/auth/session')).status(),200);
      await page.getByRole('button',{name:'Sign out'}).click();
      await page.waitForURL(origin+'/admin/index.html');
      assert.equal((await page.request.get(origin+'/api/auth/session')).status(),401);
      console.log('PASS single-origin proxy login, refresh, CSRF rejection and logout');
    } finally { await browser.close(); }
  }
} finally {server.closeAllConnections();await new Promise(r=>server.close(r));}
} finally {
  proxy.closeAllConnections();
  if (proxy.listening) await new Promise(r=>proxy.close(r));
  await rm(temporary,{recursive:true,force:true});
}
