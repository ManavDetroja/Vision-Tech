// Standalone loopback rehearsal. Own both standard ports before making any requests to them.
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { checkLocalPublicPages } from './staging-public-browser.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const site = 'http://127.0.0.1:5500', api = 'http://127.0.0.1:4175';
const products = JSON.parse(await readFile(new URL('../../js/data/products.json', import.meta.url), 'utf8'));
const mail = 'admin@example.invalid', password = randomUUID(), token = randomUUID(), user = {id: randomUUID(), email: mail};
const unexpected = [];
function fixture(req, res, body) {
  const url = new URL(req.url, 'http://fixture.invalid');
  const path = url.pathname, params = url.searchParams;
  const json = (data, status = 200) => res.writeHead(status, {'Content-Type':'application/json'}).end(JSON.stringify(data));
  if (path === '/auth/v1/token' && body.email === mail && body.password === password)
    return json({access_token:token, refresh_token:'fixture-refresh', expires_in:3600, user});
  if (path === '/auth/v1/user' && req.headers.authorization === 'Bearer ' + token) return json(user);
  if (path === '/auth/v1/logout') return res.writeHead(204).end();
  if (path === '/rest/v1/rpc/record_own_login') return json(null);
  if (path === '/rest/v1/rpc/admin_dashboard_stats') return json({enquiriesTotal:0,new:0,contacted:0,inProgress:0,
    converted:0,closed:0,followUpDue:0,products:products.length,monthly:[]});
  if (path === '/rest/v1/rpc/public_contact_settings') return json({});
  if (path === '/rest/v1/profiles' && params.get('id') === 'eq.' + user.id)
    return json([{id:user.id, role:'ADMIN', account_state:'ACTIVE', full_name:'Fixture Manager'}]);
  if (path === '/rest/v1/products') return json(products.map(record => ({
    id:record.id, model:record.model, category_id:record.categoryId, record, is_visible:true
  })));
  if (/^\/rest\/v1\/(enquiries|profiles|admin_notifications|notification_delivery|product_media|admin_activity|service_content)$/.test(path)) {
    if (req.method === 'HEAD') return res.writeHead(200, {'Content-Range':'*/0'}).end();
    if (req.method === 'GET') return json([]);
  }
  unexpected.push(req.method + ' ' + path);
  return json({},404);
}
const provider = createServer(async (req,res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  fixture(req,res,JSON.parse(Buffer.concat(chunks).toString() || '{}'));
});
async function verifyDashboard() {
  const {chromium} = createRequire(import.meta.url)(process.env.VT_PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({headless:true,executablePath:process.env.VT_BROWSER_EXECUTABLE});
  try {
    const context = await browser.newContext({serviceWorkers:'block'});
    await context.route('**/*', route => [site,api].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.name));
    await page.goto(site + '/admin/index.html');
    const canonical = await page.evaluate(async () => {
      const {publicProductImagePath} = await import('/js/components/product-image.js');
      return publicProductImagePath({publishedMedia:['94be55e1-8ae4-4634-b9cf-74193bd757cf']});
    });
    assert.equal(canonical, '/api/public/product-images/94be55e1-8ae4-4634-b9cf-74193bd757cf');
    await page.locator('#admin-email').fill(mail);
    await page.locator('#admin-password').fill(password);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await page.getByRole('heading',{name:'Dashboard overview'}).waitFor();
    const cookie = (await context.cookies(api + '/api/auth/session')).find(c => c.name === 'vt_admin_session');
    assert.ok(cookie?.httpOnly && cookie.path === '/api' && cookie.sameSite === 'Strict');
    await page.reload();
    await page.getByRole('heading',{name:'Dashboard overview'}).waitFor();
    console.log('PASS synthetic login, opaque session cookie and refresh');
    const sections = [
      ['dashboard','overview','Dashboard overview'], ['enquiries','enquiries','Customer enquiries'],
      ['notifications','notifications','Notifications'], ['activity','activity','Administrative activity'],
      ['staff','staff','Staff accounts'], ['products','products','Product catalogue'],
      ['product-images','products','Product image review'], ['services','services','Service content']
    ];
    for (const [path,endpoint,heading] of sections) {
      const result = page.waitForResponse(r => {
        const url = new URL(r.url());
        return url.origin === api && url.pathname === '/api/admin/' + endpoint && !url.searchParams.has('view');
      });
      await page.goto(site + '/admin/' + path + '.html');
      assert.equal((await result).status(),200,path);
      await page.getByRole('heading',{name:heading,exact:true}).waitFor();
      console.log('PASS protected section', path);
    }
    await page.getByRole('button',{name:'Sign out'}).click();
    await page.waitForURL(site + '/admin/index.html');
    const session = await context.request.get(api + '/api/auth/session');
    assert.equal(session.status(),401);
    assert.deepEqual(errors,[]);
    console.log('PASS logout invalidated the session');
  } finally { await browser.close(); }
}
const directory = await mkdtemp(join(tmpdir(),'vt-offline-site-'));
let child, exited;
try {
  provider.listen(0,'127.0.0.1'); await once(provider,'listening');
  const envFile = join(directory,'synthetic.env');
  const settings = { SUPABASE_URL:'http://127.0.0.1:'+provider.address().port, APP_ORIGIN:site, ADMIN_API_PORT:'4175',
    SUPABASE_PUBLISHABLE_KEY:'fixture-public', SUPABASE_SECRET_KEY:'fixture-private', RATE_LIMIT_HASH_SECRET:randomUUID(),
    NODE_ENV:'development', NOTIFICATION_WORKER_ENABLED:'false', TRUST_PROXY:'false' };
  await writeFile(envFile,Object.entries(settings).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(path|systemroot|windir|temp|tmp|home|userprofile)$/i.test(k)));
  child = spawn(process.execPath,['--env-file='+envFile,'scripts/start-local-enquiry-api.mjs','--site'],
    {cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
  exited = once(child,'exit');
  await new Promise((resolve,reject) => {
    let log = '';
    const timeout = setTimeout(()=>reject(Error('Loopback startup timed out.')),10000);
    child.stdout.on('data',chunk=>{
      log += chunk.toString();
      if (log.includes('Port 5500 already has a listener')) {clearTimeout(timeout); reject(Error('Port 5500 is occupied.'));}
      if (log.includes('Local frontend ready on '+site+'/') && log.includes('Local enquiry API ready')) {clearTimeout(timeout); resolve();}
    });
    exited.then(()=>{clearTimeout(timeout);reject(Error('Could not bind both local ports.'));}, reject);
  });
  assert.equal((await (await fetch(api+'/api/health')).json()).databaseReachable,true);
  assert.equal((await fetch(site+'/.env')).status,404);
  if (process.env.VT_PLAYWRIGHT_MODULE) {
    await verifyDashboard();
    await checkLocalPublicPages();
  } else {
    console.log('SKIP browser-only dashboard and public-page checks: VT_PLAYWRIGHT_MODULE is unset.');
  }
  const packageEnv = { ...env, VT_FIXTURE_EMAIL: mail, VT_FIXTURE_PASSWORD: password };
  for (const name of ['VT_PLAYWRIGHT_MODULE','VT_BROWSER_EXECUTABLE']) {
    if (process.env[name]) packageEnv[name] = process.env[name];
  }
  const pkg = await promisify(execFile)(process.execPath,['--env-file='+envFile,'services/tests/staging-package-local.mjs','--fixture'],{cwd:root,env:packageEnv});
  process.stdout.write(pkg.stdout);
  assert.deepEqual(unexpected,[]);
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {child.kill(); await exited;}
  provider.closeAllConnections();
  if (provider.listening) await new Promise(resolve=>provider.close(resolve));
  await rm(directory,{recursive:true,force:true});
}
