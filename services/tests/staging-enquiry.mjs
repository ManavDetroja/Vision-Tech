// Read-only Staging preflight. POSTs are restricted to the disposable loopback API.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createApiServer } from '../admin-api.mjs';
import { config } from '../api/config.mjs';

const ref = 'fszrsispjxunckknphaw';
const staging = 'https://' + ref + '.supabase.co';

export function readOnlyTransport(send) {
  return (input, options) => {
    const request = new Request(input, options);
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== staging || url.pathname !== '/rest/v1/enquiries'
        || request.redirect !== 'error' || url.search !== '?select=id&limit=0') {
      throw new Error('Unsafe preflight request blocked.');
    }
    return send(request);
  };
}

async function preflight() {
  assert.ok(process.env.VISIONTECH_STAGING_TEST_APPROVAL === ref, 'Explicit staging test opt-in required.');
  assert.ok(config.supabaseUrl === staging, 'Wrong target. Stopped.');
  assert.ok((await readFile(new URL('../../supabase/.temp/project-ref', import.meta.url), 'utf8')).trim() === ref,
    'Wrong linked project. Stopped.');
  config.emailProvider = 'disabled';
  config.resendKey = '';
  process.env.NOTIFICATION_WORKER_ENABLED = 'false';
  const server = createApiServer();
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  config.appOrigin = 'http://127.0.0.1:' + server.address().port;
  const local = globalThis.fetch;
  globalThis.fetch = readOnlyTransport(local);
  const id = randomUUID();
  const payload = {name:'Synthetic staging preflight', email:'qa@example.invalid', phone:'2025550142',
    message:'Synthetic preflight for enquiry verification.', enquiryType:'general', consent:true};
  async function post(suffix, body) {
    return local(config.appOrigin + '/api/enquiries' + suffix, {method:'POST',redirect:'error',
      headers:{Origin:config.appOrigin,'Content-Type':'application/json','Idempotency-Key':id},body:JSON.stringify(body)});
  }
  try {
    const health=await local(config.appOrigin+'/api/health');
    assert.equal(health.status,200);
    assert.equal((await health.json()).databaseReachable,true);
    console.log('PASS staging connectivity');
    for (const [label,suffix,body,status] of [
      ['missing consent','',{...payload,consent:false},422],
      ['invalid phone','',{...payload,phone:'abc'},422],
      ['honeypot','',{...payload,website:'fixture'},422],
      ['retired OTP route','/code',{},404]
    ]) {
      assert.equal((await post(suffix,body)).status,status,label);
      console.log('PASS',label);
    }
    const anonymous=await fetch(config.supabaseUrl+'/rest/v1/enquiries?select=id&limit=0',
      {headers:{apikey:config.publishableKey},redirect:'error'});
    assert.ok([401,403].includes(anonymous.status));
    console.log('PASS anonymous enquiry access denied');
    console.log('PASS outbound traffic restricted to zero-row reads');
  } finally {
    globalThis.fetch = local;
    server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await preflight();
}
