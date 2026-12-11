// Run in a fresh disposable vt_master_otp_test database with the project migrations applied.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createApiServer } from '../admin-api.mjs';
import { config } from '../api/config.mjs';
import { processDelivery } from '../api/notification-mail.mjs';
import { createSmtpCapture } from './helpers/smtp-capture.mjs';

const port=Number(process.env.VT_LOCAL_PGPORT);
assert.ok(Number.isInteger(port) && port>1024 && port<=65535,'Specify the disposable local PG port');
const db='vt_master_otp_test';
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
const smtp = await createSmtpCapture();
const realFetch=globalThis.fetch;
Object.assign(config,{supabaseUrl:'http://127.0.0.1:1',publishableKey:'fixture',secretKey:'fixture',rateSecret:'local-fixture'.repeat(4),
  emailProvider:'smtp',emailFrom:'VisionTech Test <qa@example.invalid>',smtpHost:smtp.host,smtpPort:smtp.port,smtpSecure:false,
  smtpUsername:'',smtpPassword:'',localOtpRecipient:'otp-test@example.invalid'});
let code;
globalThis.fetch=async(url,opts)=>{
  const b=JSON.parse(opts.body);
  const issue=url===config.supabaseUrl+'/rest/v1/rpc/issue_enquiry_challenge';
  assert.ok(issue || url===config.supabaseUrl+'/rest/v1/rpc/verify_enquiry_challenge');
  const vars=Object.fromEntries(Object.entries(b).map(([k,v])=>[k,typeof v==='string'?v:JSON.stringify(v)]));
  const stmt=issue ? "select public.issue_enquiry_challenge(:'p_id',:'p_email_tag',:'p_ip_tag',:'p_proof')" :
    "select public.verify_enquiry_challenge(:'p_payload'::jsonb,:'p_idempotency_key',:'p_rate_hash',:'p_proof')";
  const result=await query("begin;set local role service_role;set local request.jwt.claim.role='service_role';"+stmt+";commit;",vars);
  return Response.json(issue ? result : JSON.parse(result));
};
const server=createApiServer();server.listen(0,'127.0.0.1');await once(server,'listening');
config.appOrigin='http://127.0.0.1:'+server.address().port;
const key=randomUUID();
const body={name:'Isolated QA',email:'otp-test@example.invalid',phone:'2025550154',message:'Synthetic end to end request in a disposable database.',consent:true,enquiryType:'general'};
async function post(suffix,extra={}) {
  const r=await realFetch(config.appOrigin+'/api/enquiries'+suffix,{method:'POST',headers:{
    'Content-Type':'application/json',Origin:config.appOrigin,'Idempotency-Key':key},body:JSON.stringify({...body,...extra})});
  return [r.status,await r.json()];
}
try {
  assert.equal((await post(''))[0],422);
  let smtpIndex=smtp.messages.length;
  assert.equal((await post('/code'))[0],202);
  code=extractOtp(await smtp.waitForMessage(smtpIndex));
  assert.equal((await post('/code'))[0],429);
  const wrongCode = (code.startsWith('0') ? '1' : '0') + code.slice(1);
  assert.equal((await post('',{code:wrongCode}))[0],422);
  await query("update vt_verification.enquiry_email_challenges set issued_at=now()-interval '11 minutes' where request_id=:'id'",{id:key});
  assert.equal((await post('',{code}))[0],422);
  smtpIndex=smtp.messages.length;
  assert.equal((await post('/code'))[0],202);
  code=extractOtp(await smtp.waitForMessage(smtpIndex));
  assert.equal((await post('',{code,email:'other@example.invalid'}))[0],422);
  assert.equal(await query('select count(*) from public.enquiries'),'0');
  console.log('PASS HTTP cooldown, wrong and expired code rejection, resend and payload binding');
  const replies=await Promise.all([post('',{code}),post('',{code})]);
  assert.deepEqual(replies.map(r=>r[0]).sort(),[200,201]);
  assert.equal(replies[0][1].enquiryId,replies[1][1].enquiryId);
  const retry = await post('',{code});
  assert.equal(retry[0],200);
  assert.equal(retry[1].enquiryId,replies[0][1].enquiryId);
  assert.equal((await post('/code'))[0],409);
  assert.equal(await query("select (select count(*) from public.enquiries)||'|'||(select count(*) from public.email_outbox)||'|'||(select count(*) from public.notification_delivery where outbox_id is not null)"),'1|1|1');
  console.log('PASS HTTP to real PostgreSQL: no unverified records, one receipt on concurrent verification, one enquiry/outbox/delivery job');
  const stored=JSON.parse(await query("select json_build_array(customer_name,customer_email,customer_phone,customer_message,status) from public.enquiries"));
  assert.deepEqual(stored,[body.name,body.email,body.phone,body.message,'NEW']);
  // Separate synthetic email tags isolate the existing per-IP admission limit.
  for(let i=1;i<=6;i++){
    const args={id:randomUUID(),tag:String(i).repeat(64),body:JSON.stringify(body)};
    const run=()=>query("begin;set local role service_role;set local request.jwt.claim.role='service_role';"+
      "select public.issue_enquiry_challenge(:'id',:'tag',repeat('7',64),repeat('9',64));"+
      "select public.verify_enquiry_challenge(:'body',:'id',repeat('8',64),repeat('9',64));commit;",args);
    if(i<=5) assert.equal(JSON.parse((await run()).split(/\r?\n/).pop()).accepted,true);
    else await assert.rejects(run,/Disposable SQL operation failed/);
  }
  assert.equal(await query('select count(*) from public.enquiries'),'6');
  console.log('PASS stored customer fields and NEW status; five accepted from one synthetic bucket, sixth rejected');
  await verifyDelivery(key);
} finally {
  globalThis.fetch=realFetch;server.closeAllConnections();await new Promise(r=>server.close(r));
  await smtp.close();
}

function extractOtp(message) {
  const body=message.match(/Content-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)/);
  assert.ok(body,'captured synthetic SMTP mail has a MIME body');
  const text=Buffer.from(body[1].replace(/\s/g,''),'base64').toString('utf8');
  const match=text.match(/\b(\d{6})\b/);
  assert.ok(match,'captured local SMTP body contains a six-digit code');
  return match[1];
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
