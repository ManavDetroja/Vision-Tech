import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { createApiServer } from '../admin-api.mjs';
import { config } from '../api/config.mjs';
import { sessions } from '../api/session-store.mjs';

Object.assign(config, {
  supabaseUrl: 'http://127.0.0.1:1', publishableKey: 'test-public', secretKey: 'test-private',
  appOrigin: 'http://127.0.0.1:5500', rateSecret: 'unit-only-'.repeat(4)
});
const http = globalThis.fetch;
const userId = randomUUID();
const target = randomUUID();
let role = 'STAFF';
let active = true;
let product;
let calls = [];
// The real HTTP/router/session code runs. Only provider calls are replaced.
globalThis.fetch = async (url, opts) => {
  const { pathname, searchParams } = new URL(url);
  const body = opts.body && JSON.parse(opts.body);
  calls.push({ pathname, searchParams, body, headers: opts.headers });
  if (pathname === '/auth/v1/user') return Response.json({ id: userId });
  if (pathname === '/rest/v1/profiles') {
    if (searchParams.get('id') === 'eq.'+target) return Response.json([{id:target,role:'STAFF',account_state:'ACTIVE'}]);
    return Response.json([{ id: userId, role, account_state: active ? 'ACTIVE' : 'DISABLED' }]);
  }
  if (pathname === '/rest/v1/rpc/admin_set_staff') return Response.json(null);
  if (pathname === '/rest/v1/notification_delivery' && opts.method === 'HEAD') {
    return new Response(null, { headers: { 'Content-Range': '*/2' } });
  }
  if (pathname === '/rest/v1/notification_delivery') {
    assert.equal(searchParams.get('select'),'id,attempts,next_attempt');
    return Response.json([{id:'test-job',attempts:6,next_attempt:null}]);
  }
  if (pathname === '/rest/v1/site_settings' || pathname === '/rest/v1/service_content') return Response.json([]);
  if (pathname === '/rest/v1/rpc/admin_update_site_settings') return Response.json(null);
  if (pathname === '/rest/v1/rpc/admin_update_service') return Response.json(body.p_record);
  if (pathname === '/rest/v1/rpc/admin_dashboard_stats') return Response.json({closed:2,converted:0});
  if (pathname === '/rest/v1/enquiries') return Response.json([{id:target,customer_message:'Sample',idempotency_key:'private',rate_hash:'private'}]);
  if (pathname === '/rest/v1/enquiry_notes' || pathname === '/rest/v1/email_outbox') return Response.json([]);
  if (pathname === '/rest/v1/rpc/admin_update_enquiry_status') return Response.json({id:target,status:body.p_status,rate_hash:'private'});
  if (pathname === '/rest/v1/admin_activity') return Response.json([]);
  if (pathname === '/rest/v1/admin_notifications') {
    if (opts.method === 'HEAD') return new Response(null, { headers: { 'Content-Range': '*/0' } });
    return Response.json([]);
  }
  if (pathname === '/rest/v1/products') return Response.json(product ? [product] : []);
  if (pathname === '/rest/v1/product_media') return Response.json([]);
  if (pathname === '/rest/v1/rpc/admin_save_catalogue_product') {
    product = { id: body.p_id, model: 'VT-TEST', record: { ...product?.record, ...body.p_changes },
      is_visible: body.p_visible, updated_at: String(calls.length) };
    return Response.json(product);
  }
  if (pathname === '/rest/v1/rpc/admin_add_enquiry_note') return Response.json({ note: body.p_note, author_id:userId, enquiry_id:body.p_enquiry_id });
  throw Error('Unexpected provider operation in fixture');
};
const server = createApiServer();
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const session = () => sessions.create({ userId, accessToken: 'fixture-user-token', expiresAt: Date.now()/1000+3600 });
async function request(method, path, id, body) {
  const response = await http('http://127.0.0.1:' + server.address().port + '/api/admin/' + path, {
    method, headers: { Origin: config.appOrigin, ...(id && { Cookie: 'vt_admin_session=' + id }),
      ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body)
  });
  return { status: response.status, data: await response.json() };
}
after(async () => {
  globalThis.fetch = http;
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
});

const managerRoutes = [
  ['GET','staff'], ['GET','staff/'+target], ['POST','staff/invite'], ['POST','staff/update'],
  ['GET','products'], ['POST','products'], ['PATCH','products/vt-test'], ['POST','products/images'],
  ['GET','products/images/'+target], ['POST','products/images/'+target+'/review'],
  ['GET','services'], ['PATCH','services/cctv-installation'], ['GET','assignees'],
  ['PATCH','enquiries/'+target+'/assign'], ['POST','email-outbox/'+target+'/retry']
];
const superRoutes = [['GET','settings'], ['PATCH','settings'], ['DELETE','enquiries/'+target]];
const staffRoutes = [
  ['GET','overview'], ['GET','activity'], ['GET','enquiries'], ['GET','enquiries/'+target],
  ['PATCH','enquiries/'+target+'/status'], ['PATCH','enquiries/'+target+'/follow-up'],
  ['POST','enquiries/'+target+'/notes'], ['GET','notifications'], ['POST','notifications/read-all'],
  ['POST','notifications/'+target+'/read']
];

test('anonymous requests to every private route family stop before provider access', async () => {
  calls = [];
  for (const [method,path] of [...managerRoutes,...superRoutes,...staffRoutes]) {
    assert.equal((await request(method,path)).status,401,method+' '+path);
  }
  assert.equal(calls.length,0);
});
test('staff and manager requests respect server role boundaries', async () => {
  const id = session();
  role = 'STAFF';
  for (const [method,path] of [...managerRoutes,...superRoutes]) {
    assert.equal((await request(method,path,id)).status,403,method+' '+path);
  }
  role = 'ADMIN';
  for (const [method,path] of [...superRoutes,['POST','products/images/'+target+'/review']]) {
    assert.equal((await request(method,path,id)).status,403,method+' '+path);
  }
});
test('notification polling preserves idle deadline; disabled session is revoked', async () => {
  const id = session();
  const entry = sessions.get(id);
  entry.idleUntil = Date.now()+60000;
  const deadline = entry.idleUntil;
  assert.equal((await request('GET','notifications?view=count',id)).data.unread,0);
  assert.equal(entry.idleUntil,deadline);
  active = false;
  try {
    const denied = await request('GET','overview',id);
    assert.equal(denied.status,403);
    assert.equal(denied.data.code,'ACCOUNT_DISABLED');
    assert.equal((await request('GET','overview',id)).status,401);
  } finally { active = true; }
});
test('activity rejects invalid actor, notes and notification updates retain user scope', async () => {
  const id = session();
  role = 'STAFF';
  assert.equal((await request('GET','activity?actor=invalid',id)).status,422);
  assert.equal((await request('POST','enquiries/'+target+'/notes',id,{note:'   '})).status,422);
  const note = await request('POST','enquiries/'+target+'/notes',id,{note:'Local fixture'});
  assert.equal(note.status,201);
  assert.equal(calls.at(-1).body.p_enquiry_id,target);
  assert.equal(calls.at(-1).headers.Authorization,'Bearer fixture-user-token');
  assert.equal((await request('POST','notifications/read-all',id)).status,200);
  assert.equal(calls.at(-1).searchParams.get('recipient_id'),'eq.'+userId);
  assert.equal(calls.at(-1).headers.apikey,config.publishableKey);
});
test('managers create, read, edit, archive and restore products through existing RPC', async () => {
  role = 'ADMIN';
  const id = session();
  const record = { categoryId:'ip-cameras', features:[], featured:false, specifications:{}, resolutionMp:null, name:'Fixture' };
  const payload = { model:'VT-TEST', record, isVisible:false };
  assert.equal((await request('POST','products',id,payload)).status,201);
  assert.equal((await request('GET','products',id)).data.products[0].id,'vt-test');
  role = 'SUPER_ADMIN';
  for (const isVisible of [true,false,true]) {
    const result = await request('PATCH','products/vt-test',id,{...payload,isVisible,expected:product.updated_at});
    assert.equal(result.status,200);
    assert.equal(result.data.product.is_visible,isVisible);
    assert.equal(calls.at(-1).headers.Authorization,'Bearer fixture-user-token');
  }
  assert.equal((await request('PATCH','products/vt-test',id,{...payload,expected:'stale'})).status,409);
});

test('staff update uses authenticated actor and refuses self-edit or admin promotion by an admin', async () => {
  role = 'ADMIN';
  const id = session();
  const fields = { userId:target,fullName:'Test fixture',email:'fixture@example.invalid',role:'STAFF',accountState:'DISABLED',confirm:true };
  assert.equal((await request('POST','staff/update',id,{...fields,role:'ADMIN'})).status,403);
  assert.equal((await request('POST','staff/update',id,{...fields,userId})).status,403);
  const changed = await request('POST','staff/update',id,fields);
  assert.equal(changed.status,200);
  assert.equal(changed.data.updated,true);
  assert.equal(calls.at(-1).pathname,'/rest/v1/rpc/admin_set_staff');
  assert.equal(calls.at(-1).body.p_actor,userId);
  assert.equal(calls.at(-1).body.p_target,target);
});

test('delivery summary is manager-only and returns aggregate counts',async()=>{
  role='STAFF';
  assert.equal((await request('GET','email-outbox/summary',session())).status,403);
  for(role of ['ADMIN','SUPER_ADMIN']) {
    const result=await request('GET','email-outbox/summary',session());
    assert.equal(result.status,200);
    assert.deepEqual(result.data,role==='SUPER_ADMIN' ? {pending:2,review:2,reviewJobs:[{id:'test-job',attempts:6,next_attempt:null}]} : {pending:2,review:2});
  }
});

test('enquiry detail and lifecycle calls use the acting user; invalid statuses and dates stop before mutation',async()=>{
  role='STAFF';const id=session();
  const detail=await request('GET','enquiries/'+target,id);
  assert.deepEqual(detail.data.enquiry,{id:target,customer_message:'Sample'});
  assert.equal(calls.findLast(call=>call.pathname==='/rest/v1/enquiries').searchParams.get('select').includes('*'),false);
  for(const [path,body] of [['status',{status:'INVALID'}],['follow-up',{followUpDate:'2026-02-31'}]]) {
    assert.equal((await request('PATCH','enquiries/'+target+'/'+path,id,body)).status,422);
  }
  const result=await request('PATCH','enquiries/'+target+'/status',id,{status:'CONTACTED'});
  assert.deepEqual(result.data.enquiry,{id:target,status:'CONTACTED'});
  assert.equal(calls.at(-1).headers.Authorization,'Bearer fixture-user-token');
});

test('service editor and SUPER_ADMIN settings use user-scoped RPCs and require explicit publication choices',async()=>{
  role='ADMIN';const id=session();
  const drafts=(await request('GET','services',id)).data.services;
  const service=drafts[0];
  assert.equal((await request('PATCH','services/'+service.id,id,{record:service.record})).status,422);
  assert.equal((await request('PATCH','services/'+service.id,id,{record:service.record,isVisible:false})).status,200);
  assert.equal(calls.at(-1).headers.Authorization,'Bearer fixture-user-token');
  role='SUPER_ADMIN';
  const settings=(await request('GET','settings',id)).data.settings;
  assert.equal((await request('PATCH','settings',id,{settings:{}})).status,422);
  assert.equal((await request('PATCH','settings',id,{settings})).status,200);
  assert.equal(calls.at(-1).headers.Authorization,'Bearer fixture-user-token');
});

test('a direct-save database without RESOLVED cannot mislabel or change a closed record',async()=>{
  role='ADMIN';
  const id=session();
  const values=await request('GET','overview?view=statuses',id);
  assert.deepEqual(values.data.statuses,['NEW','CONTACTED','IN_PROGRESS','CONVERTED','CLOSED']);
  calls=[];
  assert.equal((await request('PATCH','enquiries/'+target+'/status',id,{status:'RESOLVED'})).status,422);
  assert.ok(!calls.some(call=>call.pathname.includes('admin_update_enquiry_status')));
});
test('combining status sorting, search and dates preserves the authenticated request and a stable tie-breaker',async()=>{
  role='STAFF';
  const id=session();
  for (const [key,order] of [['status','status.asc'],['status-desc','status.desc']]) {
    const result=await request('GET','enquiries?status=NEW&sort='+key+'&q=Sample&from=2026-01-01&to=2026-01-02',id);
    assert.equal(result.status,200);
    const {headers,searchParams}=calls.at(-1);
    assert.equal(headers.Authorization,'Bearer fixture-user-token');
    assert.equal(searchParams.get('order'),order+',created_at.desc,id.asc');
    assert.equal(searchParams.get('status'),'eq.NEW');
    assert.match(searchParams.get('or'),/customer_name\.ilike/);
    assert.equal(searchParams.getAll('created_at').length,2);
  }
});
test('archive rejects stale, unconfirmed or mixed requests before mutation',async()=>{
  role='ADMIN';
  const id=session();
  calls=[];
  for (const [body,code] of [[{action:'archive'},422],[{action:'archive',confirm:true,record:{}},422],
    [{action:'restore',confirm:true,expected:'stale'},409]]) {
    assert.equal((await request('PATCH','products/vt-test',id,body)).status,code);
  }
  assert.ok(!calls.some(call=>call.pathname.includes('save_catalogue_product')));
});
