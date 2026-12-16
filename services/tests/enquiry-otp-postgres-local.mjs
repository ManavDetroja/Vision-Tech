// The historical filename is retained for local tooling. No OTP draft is needed.
// Run in a fresh disposable vt_direct_submission_test database with the ten baseline migrations applied.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createApiServer } from '../admin-api.mjs';
import { config } from '../api/config.mjs';
import { processDelivery } from '../api/notification-mail.mjs';

const port=Number(process.env.VT_LOCAL_PGPORT);
assert.ok(Number.isInteger(port) && port>1024 && port<=65535,'Specify the disposable local PG port');
const db='vt_direct_submission_test';
function query(sql, variables={}) {
  return new Promise((resolve,reject)=>{
    const args=['-XAtqw','-h','127.0.0.1','-p',String(port),'-U','postgres','-d',db,'-v','ON_ERROR_STOP=1'];
    for(const [k,v] of Object.entries(variables)) args.push('-v',k+'='+v);
    const env={...process.env};for(const k of Object.keys(env)) if(k.startsWith('PG')) delete env[k];
    const child=spawn(process.env.VT_LOCAL_PSQL || 'psql',args,{env,windowsHide:true});
    let stdout='';child.stdout.on('data',b=>stdout+=b);
    child.stderr.resume();child.on('error',reject);
    child.on('close',code=>code?reject(Error('Disposable SQL operation failed')):resolve(stdout.trim()));
    child.stdin.on('error',()=>{});child.stdin.end(sql+'\n');
  });
}
assert.equal(await query("select current_database()||'|'||inet_server_addr()||'|'||inet_server_port()"),db+'|127.0.0.1/32|'+port);
assert.equal(await query('select count(*) from public.enquiries'), '0');
assert.equal(await query('select count(*) from auth.users'),'0');
const realFetch=globalThis.fetch;
Object.assign(config,{supabaseUrl:'http://127.0.0.1:1',publishableKey:'fixture',secretKey:'fixture',
  rateSecret:'local-fixture'.repeat(4),emailProvider:'disabled',emailFrom:'test@example.invalid'});
globalThis.fetch=async(url,opts)=>{
  const b=JSON.parse(opts.body);
  assert.equal(url,config.supabaseUrl+'/rest/v1/rpc/submit_public_enquiry');
  const vars={body:JSON.stringify(b.p_payload),key:b.p_idempotency_key,hash:b.p_rate_hash};
  const result=await query("begin;set local role service_role;set local request.jwt.claim.role='service_role';"+
    "select public.submit_public_enquiry(:'body'::jsonb,:'key',:'hash');commit;",vars);
  return Response.json(JSON.parse(result));
};
const server=createApiServer();server.listen(0,'127.0.0.1');await once(server,'listening');
config.appOrigin='http://127.0.0.1:'+server.address().port;
const key=randomUUID();
const body={name:'Isolated QA',email:'',phone:'2025550154',message:'Synthetic end to end request in a disposable database.',consent:true,enquiryType:'general'};
async function post(suffix,extra={}) {
  const r=await realFetch(config.appOrigin+'/api/enquiries'+suffix,{method:'POST',headers:{
    'Content-Type':'application/json',Origin:config.appOrigin,'Idempotency-Key':key},body:JSON.stringify({...body,...extra})});
  return [r.status,await r.json()];
}
try {
  assert.equal((await post('/code'))[0],404);
  assert.equal((await post('',{phone:'invalid'}))[0],422);
  assert.equal(await query('select count(*) from public.enquiries'),'0');
  const replies=await Promise.all([post(''),post('')]);
  assert.deepEqual(replies.map(r=>r[0]).sort(),[200,201]);
  assert.equal(replies[0][1].enquiryId,replies[1][1].enquiryId);
  const retry = await post('');
  assert.equal(retry[0],200);
  assert.equal(retry[1].enquiryId,replies[0][1].enquiryId);
  assert.equal(await query("select (select count(*) from public.enquiries)||'|'||(select count(*) from public.email_outbox)||'|'||(select count(*) from public.notification_delivery where outbox_id is not null)"),'1|1|1');
  console.log('PASS HTTP to real PostgreSQL: one receipt on concurrent phone-only submission, one enquiry/outbox/delivery job');
  const stored=JSON.parse(await query("select json_build_array(customer_name,customer_email,customer_phone,customer_message,status) from public.enquiries"));
  assert.deepEqual(stored,[body.name,body.email,body.phone,body.message,'NEW']);
  const admin=randomUUID();
  await query("insert into auth.users(id,email) values(:'actor','admin@example.invalid');"+
    "update public.profiles set role='ADMIN',account_state='ACTIVE' where id=:'actor';",{actor:admin});
  const manage = sql => query("begin;set local role authenticated;set local request.jwt.claim.role='authenticated';"+
    "set local request.jwt.claim.sub=:'actor';"+sql+";commit;",{actor:admin,key});
  assert.equal(await manage("select customer_message from public.enquiries where idempotency_key=:'key'"),body.message);
  assert.equal(await manage("select (public.admin_update_enquiry_status((select id from public.enquiries where idempotency_key=:'key'),'CONTACTED')).status"),'CONTACTED');
  assert.equal(await manage("select status from public.enquiries where idempotency_key=:'key'"),'CONTACTED');
  assert.equal(await query("select count(*) from public.admin_activity where action='ENQUIRY_STATUS_CHANGED' and actor_id=:'actor'",{actor:admin}),'1');
  assert.equal(await query("select has_function_privilege('anon','public.submit_public_enquiry(jsonb,uuid,text)','execute') or has_function_privilege('authenticated','public.submit_public_enquiry(jsonb,uuid,text)','execute')"),'f');
  assert.equal(await query("select count(*) from public.enquiries where idempotency_key=:'key' and customer_email=''",{key}),'1');
  console.log('PASS authenticated admin read, status persistence, audit entry, RPC isolation');
  for(let i=1;i<=6;i++){
    const run=()=>query("begin;set local role service_role;set local request.jwt.claim.role='service_role';"+
      "select public.submit_public_enquiry(:'body',:'id',repeat('8',64));commit;",{id:randomUUID(),body:JSON.stringify(body)});
    if(i<=5) assert.equal(JSON.parse(await run()).accepted,true);
    else await assert.rejects(run,/Disposable SQL operation failed/);
  }
  assert.equal(await query('select count(*) from public.enquiries'),'6');
  console.log('PASS stored customer fields and NEW status; five accepted from one synthetic bucket, sixth rejected');
  await verifyDelivery(key);
} finally {
  globalThis.fetch=realFetch;server.closeAllConnections();await new Promise(r=>server.close(r));
}

// Exercise the real worker and SQL triggers using a targeted disposable outbox.
// Only the provider and the transport between PostgREST-shaped requests and SQL are substituted.
async function verifyDelivery(requestId) {
  // The queue regression uses only this disposable database and a synthetic
  // provider transport. It never contacts a real provider or staging queue.
  config.emailProvider='resend';
  config.resendKey='disposable-test-fixture';
  const box = await query("select b.id from public.email_outbox b join public.enquiries e on e.id=b.enquiry_id where e.idempotency_key=:'key'",{key:requestId});
  assert.match(box,/^[0-9a-f-]{36}$/);
  config.enquiryNotificationEmail = 'operator@example.invalid';
  config.adminUrl = config.appOrigin + '/admin/dashboard.html';
  const sends = [];
  globalThis.fetch = async (url, options) => {
    const payload = options.body && JSON.parse(options.body);
    if (url === 'https://api.resend.com/emails') {
      assert.deepEqual(payload.to,[config.enquiryNotificationEmail]);
      assert.equal(payload.bcc,undefined);
      sends.push(options.headers['Idempotency-Key']);
      return sends.length === 1 ? Response.json({}, {status:503}) : Response.json({id:'fixture-accepted'});
    }
    const {origin,pathname,searchParams} = new URL(url);
    assert.equal(origin,config.supabaseUrl);
    assert.equal(options.headers.apikey,config.secretKey);
    const id = searchParams.get('id')?.replace(/^eq\./,'');
    let statement, variables = {id:id || box};
    if (pathname === '/rest/v1/rpc/claim_notification_delivery') {
      assert.equal(payload.p_outbox,box);
      statement = "select row_to_json(q) from public.claim_notification_delivery(:'id') q";
    } else if (pathname === '/rest/v1/email_outbox') {
      assert.equal(id,box);
      statement = "select row_to_json(b) from (select enquiry_id,recipient_ids,status from public.email_outbox where id=:'id') b";
    } else if (pathname === '/rest/v1/enquiries') {
      statement = "select row_to_json(e) from (select enquiry_code,customer_name,enquiry_type,product_model,customer_message from public.enquiries where id=:'id') e";
    } else {
      assert.equal(pathname,'/rest/v1/notification_delivery');
      assert.equal(options.method,'PATCH');
      variables = {...variables,lease:searchParams.get('lease').replace(/^eq\./,''),body:JSON.stringify(payload)};
      const changes = Object.hasOwn(payload,'fingerprint')
        ? "fingerprint=p->>'fingerprint', first_send=(p->>'first_send')::timestamptz"
        : "state=p->>'state', lease=null, provider_id=p->>'provider_id', last_error=p->>'last_error', next_attempt=(p->>'next_attempt')::timestamptz";
      statement = "update public.notification_delivery set "+changes+" from (select :'body'::jsonb p) v where id=:'id' and lease=:'lease' returning json_build_object('id',id)";
    }
    const result = await query("begin;set local role service_role;"+statement+";commit;",variables);
    return Response.json(result ? result.split(/\r?\n/).map(line=>JSON.parse(line)) : []);
  };
  const ledger = () => query("select json_build_array(q.state,q.attempts,b.status,b.provider_message_id,q.lease is null) from public.notification_delivery q join public.email_outbox b on b.id=q.outbox_id where b.id=:'id'",{id:box}).then(JSON.parse);
  assert.equal((await processDelivery(box)).state,'PENDING');
  assert.deepEqual(await ledger(),['PENDING',1,'FAILED',null,true]);
  console.log('PASS synthetic provider failure released the lease and persisted a retry');
  assert.equal((await processDelivery(box)).state,'ACCEPTED');
  assert.deepEqual(await ledger(),['ACCEPTED',2,'SENT','fixture-accepted',true]);
  assert.deepEqual(await processDelivery(box),{accepted:true});
  assert.equal(sends.length,2);
  assert.equal(sends[0],sends[1]);
  console.log('PASS targeted retry reused the key, persisted acceptance and skipped a third send');
}
