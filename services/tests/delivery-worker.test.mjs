import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../api/config.mjs';
import { processDelivery } from '../api/notification-mail.mjs';

function fixture(t,{status=200,attempts=1,previous=null}={}) {
  Object.assign(config,{supabaseUrl:'http://127.0.0.1:1',secretKey:'fixture',emailProvider:'resend',resendKey:'fixture',
    emailFrom:'Desk <desk@example.invalid>',appOrigin:'https://staging.example.invalid',
    adminUrl:'https://staging.example.invalid/admin/dashboard.html',enquiryNotificationEmail:'ops@example.invalid'});
  const updates=[], sends=[];let claims=0;
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    const {pathname}=new URL(url);
    if(url==='https://api.resend.com/emails'){
      sends.push(opts.headers['Idempotency-Key']);
      return Response.json(status===200?{id:'test-provider-acceptance'}:{},{status});
    }
    assert.equal(new URL(url).origin,config.supabaseUrl);
    if(pathname.endsWith('/claim_notification_delivery')) { claims++;return Response.json([{id:'job1',lease:'lease1',outbox_id:'outbox1',attempts,...previous}]); }
    if(pathname.endsWith('/email_outbox')) return Response.json([{enquiry_id:'enquiry1',recipient_ids:[]}]);
    if(pathname.endsWith('/enquiries')) return Response.json([{enquiry_code:'VT-TEST',customer_name:'Synthetic',customer_message:'Test notification',enquiry_type:'GENERAL_ENQUIRY'}]);
    if(pathname.endsWith('/notification_delivery')){
      assert.match(url,/lease=eq.lease1/);updates.push(JSON.parse(opts.body));return Response.json([{id:'job1'}]);
    }
    throw Error('Unexpected fixture call');
  });
  return {updates,sends,claims:()=>claims};
}
test('provider acceptance persists provider ID and uses the same idempotency key for a retry',async t=>{
  const {updates,sends}=fixture(t);
  assert.equal((await processDelivery()).state,'ACCEPTED');
  assert.equal((await processDelivery()).state,'ACCEPTED');
  assert.deepEqual(sends,['visiontech-notification-job1','visiontech-notification-job1']);
  assert.equal(updates.at(-1).provider_id,'test-provider-acceptance');
});
test('provider rejection schedules retry and sixth unsuccessful attempt requires review',async t=>{
  const f=fixture(t,{status:503,attempts:1});
  assert.equal((await processDelivery()).state,'PENDING');
  assert.ok(Date.parse(f.updates.at(-1).next_attempt)>Date.now());
  t.mock.restoreAll();
  const last=fixture(t,{status:503,attempts:6});
  assert.equal((await processDelivery()).state,'REVIEW');
  assert.equal(last.updates.at(-1).provider_id,null);
  t.mock.restoreAll();
  const abandoned=fixture(t,{attempts:7});
  assert.equal((await processDelivery()).state,'REVIEW');
  assert.deepEqual(abandoned.sends,[]);
});
test('missing recipient, invalid sender and missing key never claim or send a queue job',async t=>{
  const {sends,updates,claims}=fixture(t);
  for(const [field,value] of [['enquiryNotificationEmail',''],['emailFrom','invalid'],['resendKey','']]){
    const before=config[field];config[field]=value;
    // A provider/configuration failure is detected before claiming any durable row.
    assert.equal(await processDelivery(),null);
    config[field]=before;
  }
  assert.deepEqual(sends,[]);
  assert.deepEqual(updates,[]);
  assert.equal(claims(),0);
});
