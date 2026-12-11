import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { createApiServer } from '../admin-api.mjs';
import { config } from '../api/config.mjs';
import { issueCode } from '../api/enquiry-verification.mjs';
import { createSmtpCapture } from './helpers/smtp-capture.mjs';

Object.assign(config, { supabaseUrl:'http://127.0.0.1:1', publishableKey:'fixture', secretKey:'fixture',
  rateSecret:'synthetic-key-for-isolated-tests-only', emailProvider:'resend', resendKey:'fixture', emailFrom:'qa@example.invalid',
  localOtpRecipient:'qa@example.invalid' });
const realFetch = globalThis.fetch;
const challenges = new Map();
let deliveredCode, failMail = false, providerId = 'fixture', missingRpc = false;
globalThis.fetch = async (url, options) => {
  const body = options.body && JSON.parse(options.body);
  if (url === 'https://api.resend.com/emails') {
    if (failMail) return Response.json({}, {status:503});
    deliveredCode = body.text.match(/\b\d{6}\b/)[0];
    return Response.json({id:providerId});
  }
  assert.equal(new URL(url).origin, config.supabaseUrl);
  const path = new URL(url).pathname;
  if (missingRpc) return Response.json({code:'PGRST202', message:'private schema detail'}, {status:404});
  if (path.endsWith('/issue_enquiry_challenge')) {
    if (challenges.has(body.p_id)) return Response.json('limited');
    challenges.set(body.p_id, body.p_proof);
    return Response.json('issued');
  }
  if (path.endsWith('/verify_enquiry_challenge')) {
    if (challenges.get(body.p_idempotency_key) !== body.p_proof) return Response.json({verified:false});
    return Response.json({accepted:true,enquiryCode:'VT-FIXTURE',createdAt:'2026-01-01T00:00:00Z'});
  }
  if (path.endsWith('/products')) return Response.json([]);
  if (path.endsWith('/public_contact_settings')) return Response.json({});
  throw Error('Unexpected fixture transport');
};

const server = createApiServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path.startsWith('/api/')) return false;
  if (!/^\/(?:contact\.html|(?:css|js|assets)\/[\w./-]+)$/.test(path)) { res.writeHead(404).end(); return true; }
  const type = {html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',svg:'image/svg+xml',json:'application/json'};
  try {
    const data = await readFile(new URL('../..'+path,import.meta.url));
    res.writeHead(200,{'Content-Type':type[path.split('.').pop()] || 'application/octet-stream'}).end(data);
  } catch { res.writeHead(404).end(); }
  return true;
});
server.listen(0,'127.0.0.1'); await once(server,'listening');
config.appOrigin = 'http://127.0.0.1:'+server.address().port;
after(async () => {globalThis.fetch=realFetch;server.closeAllConnections();await new Promise(r=>server.close(r));});
const payload = {name:'Fixture Customer',email:'qa@example.invalid',phone:'2025550142',consent:true,enquiryType:'general',
  message:'Please review this isolated test enquiry.'};
function send(key, suffix='', extra={}) {
  return realFetch(config.appOrigin+'/api/enquiries'+suffix, { method:'POST',
    headers:{Origin:config.appOrigin,'Content-Type':'application/json','Idempotency-Key':key},
    body:JSON.stringify({...payload,...extra}) });
}

test('local delivery requires both sender configuration and an exact approved recipient before issuing', async () => {
  const initial = { ...config };
  const count = challenges.size;
  try {
    for (const field of ['resendKey', 'emailFrom', 'localOtpRecipient']) {
      config[field] = '';
      await assert.rejects(issueCode(payload,randomUUID(),'fixture'), {status:503, code:'EMAIL_UNAVAILABLE'});
      config[field] = initial[field];
    }
    await assert.rejects(issueCode({...payload,email:'different@example.invalid'},randomUUID(),'fixture'),
      {status:403,code:'TEST_RECIPIENT_REQUIRED'});
    assert.equal(challenges.size,count);
  } finally { Object.assign(config,initial); }
});
test('missing OTP RPCs fail closed without leaking database details or acknowledging mail', async () => {
  missingRpc = true;
  try {
    const response = await send(randomUUID(),'/code');
    assert.equal(response.status,503);
    const result = await response.json();
    assert.equal(result.code,'VERIFICATION_UNAVAILABLE');
    assert.equal(result.verificationRequired,undefined);
    assert.equal(result.error.includes('schema detail'),false);
  } finally { missingRpc = false; }
});
test('unverified, blank-email and honeypot submissions stop before persistence', async () => {
  const key=randomUUID();
  for (const extra of [{},{email:''},{website:'fixture'}]) assert.equal((await send(key,'',extra)).status,422);
  assert.equal(challenges.size,0);
});
test('HTTP enquiry OTP is captured by loopback SMTP and remains bound to payload and request key', async t => {
  const capture=await createSmtpCapture();
  t.after(()=>capture.close());
  const initial={emailProvider:config.emailProvider,smtpHost:config.smtpHost,smtpPort:config.smtpPort,
    smtpSecure:config.smtpSecure,smtpUsername:config.smtpUsername,smtpPassword:config.smtpPassword,
    localOtpRecipient:config.localOtpRecipient,production:config.production};
  const originalVercelEnv=process.env.VERCEL_ENV;
  try {
    Object.assign(config,{emailProvider:'smtp',smtpHost:capture.host,smtpPort:capture.port,smtpSecure:false,
      smtpUsername:'',smtpPassword:'',localOtpRecipient:payload.email,production:false});
    delete process.env.VERCEL_ENV;
    const key=randomUUID();
    const before=capture.messages.length;
    const reply=await send(key,'/code');
    assert.equal(reply.status,202);
    const acknowledgement=await reply.json();
    assert.deepEqual(acknowledgement,{verificationRequired:true,expiresIn:600,resendAfter:60});
    deliveredCode=extractOtp(await capture.waitForMessage(before));
    assert.equal(JSON.stringify(acknowledgement).includes(deliveredCode),false);
    assert.equal((await send(key,'/code')).status,429);
    const code=deliveredCode;
    for(const change of [{email:'other@example.invalid'},{message:payload.message+' Changed.'}]) {
      assert.equal((await send(key,'',{...change,code})).status,422);
    }
    assert.equal((await send(randomUUID(),'',{code})).status,422);
    assert.equal((await send(key,'',{code})).status,201);
  } finally {
    Object.assign(config,initial);
    if(originalVercelEnv===undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV=originalVercelEnv;
  }
});
test('missing sender and failed SMTP provider never acknowledge code dispatch', async () => {
  const initial={emailFrom:config.emailFrom,emailProvider:config.emailProvider,smtpHost:config.smtpHost,
    smtpPort:config.smtpPort,smtpSecure:config.smtpSecure,smtpUsername:config.smtpUsername,
    smtpPassword:config.smtpPassword,localOtpRecipient:config.localOtpRecipient};
  try {
    config.emailFrom='invalid';
    assert.equal((await send(randomUUID(),'/code')).status,503);
    config.emailFrom=initial.emailFrom;
    const sink=await createSmtpCapture();
    const closedPort=sink.port;
    await sink.close();
    Object.assign(config,{emailProvider:'smtp',smtpHost:'127.0.0.1',smtpPort:closedPort,smtpSecure:false,
      smtpUsername:'',smtpPassword:'',localOtpRecipient:payload.email});
    assert.equal((await send(randomUUID(),'/code')).status,503);
  } finally {Object.assign(config,initial);failMail=false;}
});
test('malformed successful provider responses never acknowledge code dispatch', async () => {
  try {
    for (providerId of [null, 123, {}, '   ']) {
      const response = await send(randomUUID(), '/code');
      assert.equal(response.status, 503);
      assert.equal((await response.json()).code, 'EMAIL_UNAVAILABLE');
    }
  } finally { providerId = 'fixture'; }
});
test('mobile Chromium verifies and submits an enquiry through the Node API with isolated transports', {
  skip:!process.env.VT_PLAYWRIGHT_MODULE && 'Set VT_PLAYWRIGHT_MODULE to a local Playwright installation.'
}, async () => {
  const {chromium}=createRequire(import.meta.url)(process.env.VT_PLAYWRIGHT_MODULE);
  const browser=await chromium.launch({headless:true,executablePath:process.env.VT_BROWSER_EXECUTABLE});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];page.on('pageerror',e=>errors.push(e.name));
    await page.route('**/*',route=>new URL(route.request().url()).origin===config.appOrigin ? route.continue():route.abort());
    await page.goto(config.appOrigin+'/contact.html');
    for(const key of ['name','email','phone','message']) await page.locator('[name="'+key+'"]').fill(payload[key]);
    await page.locator('#contact-type').selectOption('general');
    await page.locator('#contact-consent').check();
    await page.locator('#contact-submit').click();
    await page.locator('#enquiry-code:visible').waitFor();
    await page.locator('#enquiry-code').fill(deliveredCode);
    await page.locator('#contact-submit').click();
    await page.locator('#contact-form-status.is-success').waitFor();
    assert.deepEqual(errors,[]);
    assert.equal(await page.locator('#contact-email').inputValue(),'');
  } finally {await browser.close();}
});

function extractOtp(message) {
  const body=message.match(/Content-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)/);
  assert.ok(body,'captured synthetic SMTP mail has a MIME body');
  const text=Buffer.from(body[1].replace(/\s/g,''),'base64').toString('utf8');
  const match=text.match(/\b(\d{6})\b/);
  assert.ok(match,'captured local SMTP body contains a six-digit code');
  return match[1];
}
