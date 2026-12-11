// Explicit opt-in: synthetic enquiries ONLY on the owner-confirmed staging reference.
// Loads credentials through node --env-file; never prints them. No schema deployment.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createApiServer } from '../admin-api.mjs';
import { config } from '../api/config.mjs';
import { sb } from '../api/supabase.mjs';

const ref = 'fszrsispjxunckknphaw';
assert.equal(process.env.VISIONTECH_STAGING_TEST_APPROVAL, ref, 'Explicit staging test opt-in required.');
assert.equal(new URL(config.supabaseUrl).hostname, `${ref}.supabase.co`, 'Wrong target; stopped.');
assert.equal((await readFile(new URL('../../supabase/.temp/project-ref', import.meta.url), 'utf8')).trim(), ref, 'Wrong linked project; stopped.');
// The live preflight checks admission boundaries. Accepted writes, rate limits and queue
// creation run in the disposable PostgreSQL suite so real staff never receive test mail.
config.resendKey = '';
const server = createApiServer();
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
config.appOrigin = 'http://127.0.0.1:' + server.address().port;
const id = randomUUID();
const payload = {name:'Synthetic staging preflight', email:'qa@example.invalid', phone:'2025550142',
  message:'Synthetic preflight for enquiry verification.', enquiryType:'general', consent:true};
async function post(suffix, body) {
  return fetch(config.appOrigin + '/api/enquiries' + suffix, {method:'POST',redirect:'error',
    headers:{Origin:config.appOrigin,'Content-Type':'application/json','Idempotency-Key':id},body:JSON.stringify(body)});
}
try {
  const health=await fetch(config.appOrigin+'/api/health');
  assert.equal(health.status,200);
  assert.equal((await health.json()).databaseReachable,true);
  console.log('PASS staging connectivity');
  for (const [label,suffix,body,status] of [
    ['missing verification code','',payload,422],
    ['missing email','/code',{...payload,email:''},422],
    ['honeypot','/code',{...payload,website:'fixture'},422],
    ['unconfigured email','/code',payload,503]
  ]) {
    assert.equal((await post(suffix,body)).status,status,label);
    console.log('PASS',label);
  }
  const anonymous=await fetch(config.supabaseUrl+'/rest/v1/enquiries?select=id&limit=0',
    {headers:{apikey:config.publishableKey},redirect:'error'});
  assert.ok([401,403].includes(anonymous.status));
  console.log('PASS anonymous enquiry access denied');
  assert.deepEqual(await sb('/rest/v1/enquiries?select=id&idempotency_key=eq.'+id,{service:true}),[]);
  console.log('PASS no staging enquiry created');
} finally {
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
