// All network requests are intercepted except those to the disposable loopback Blobs server.
import test, {before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {BlobsServer} from '@netlify/blobs/server';
import {setEnvironmentContext,getStore} from '@netlify/blobs';
import visiontech from '../../netlify/functions/visiontech.mjs';
import {config} from '../api/config.mjs';
import {hostedSessions} from '../api/hosted-sessions.mjs';

const vercel = new URL(import.meta.url).search === '?vercel';
const origin=vercel ? 'https://vt-isolated-fixture.vercel.app' : 'https://visiontech-staging--vt-fixture.netlify.app';
const branchContext={ip:'127.0.0.1',site:{name:'vt-fixture'},deploy:{context:'branch-deploy'}};
const password=randomUUID(), token=randomUUID();
const records=new Map();
let storeUnavailable=false, submissionUnavailable=false, revocations=0;
const routingEnv={VERCEL_ENV:'preview', VERCEL_BRANCH_URL:new URL(origin).host,
  VERCEL_GIT_COMMIT_REF:'feature/visiontech-staging-infrastructure',VISIONTECH_CORE_API:'enabled',
  APP_ORIGIN:origin, SUPABASE_URL:'https://fszrsispjxunckknphaw.supabase.co'};
let routes;

const user={id:randomUUID(),email:'owner@example.invalid'};
const profile={id:user.id,role:'ADMIN',account_state:'ACTIVE',full_name:'Synthetic Manager'};
const root=await mkdtemp(join(tmpdir(),'vt-core-'));
const localToken=randomUUID();
const local=new BlobsServer({directory:join(root,'store'),token:localToken,logger:()=>{}});
const realFetch=globalThis.fetch;
let row, product;
const notes=[];
let sql;
before(async()=>{
  const {address}=await local.start();
  assert.ok(['localhost','127.0.0.1'].includes(new URL(address).hostname));
  setEnvironmentContext({siteID:'fixture',token:localToken,edgeURL:address,uncachedEdgeURL:address,apiURL:address});
  Object.assign(config,{appOrigin:origin,supabaseUrl:'https://fszrsispjxunckknphaw.supabase.co',
    publishableKey:'fixture',secretKey:'fixture-private',rateSecret:randomUUID(),emailProvider:'disabled'});
  process.env.NOTIFICATION_WORKER_ENABLED='false';
  if (vercel) {
    Object.assign(process.env, routingEnv, {SUPABASE_PUBLISHABLE_KEY:config.publishableKey,
      SUPABASE_SECRET_KEY:config.secretKey, RATE_LIMIT_HASH_SECRET:config.rateSecret, EMAIL_PROVIDER:'disabled'});
    const {config:build}=await import('../../vercel.mjs');
    assert.equal(build.buildCommand,'node services/package-static-site.mjs dist --vercel');
    routes=build.routes;
  }
  globalThis.fetch=async(input,options={})=>{
    const url=new URL(input.url||input), path=url.pathname;
    if(url.origin===address) return realFetch(input,options);
    assert.equal(url.origin,config.supabaseUrl);
    const data=options.body && JSON.parse(options.body);
    if(path==='/rest/v1/visiontech_admin_sessions') {
      assert.ok(vercel);
      assert.equal(options.headers.apikey,'fixture-private');
      assert.equal(options.headers.Authorization,undefined);
      if (storeUnavailable) return Response.json({}, {status:503});
      const key=url.searchParams.get('session_hash')?.slice(3);
      if (options.method==='POST') {
        assert.deepEqual(Object.keys(data).sort(),['ciphertext','session_hash']);
        assert.match(data.session_hash,/^[a-f0-9]{64}$/);
        assert.equal(Buffer.from(data.ciphertext,'base64').includes(token),false);
        assert.equal(records.has(data.session_hash),false);
        records.set(data.session_hash,data.ciphertext);
      } else if (options.method==='DELETE') {
        if (key) records.delete(key);
        else assert.match(url.search,/expires_at=lt\./);
      } else {
        assert.ok(key);
        assert.match(url.search,/expires_at=gt\./);
        return Response.json(records.has(key) ? [{ciphertext:records.get(key)}] : []);
      }
      return new Response(null,{status:204});
    }
    if (path==='/rest/v1/admin_activity' && options.method==='POST' && options.headers.apikey==='fixture-private') return Response.json(null);
    if (path==='/auth/v1/logout') revocations++;
    if(path==='/auth/v1/token'){
      assert.equal(url.search,'?grant_type=password');
      if(data.email!==user.email || data.password!==password) return Response.json({}, {status:400});
      return Response.json({user,access_token:token,refresh_token:randomUUID(),expires_in:3600});
    }
    if(path==='/rest/v1/enquiries' && url.search==='?select=id&limit=0') {
      assert.equal(options.headers.apikey,'fixture-private');
      return Response.json([]);
    }
    if(path==='/rest/v1/rpc/submit_public_enquiry'){
      assert.equal(options.headers.apikey,'fixture-private');
      if (submissionUnavailable) return Response.json({}, {status:503});
      if(sql) {
        const receipt=await sql.submit(data);
        row=await sql.enquiry();
        return Response.json(receipt);
      }
      const p=data.p_payload;
      row={id:randomUUID(),enquiry_code:'VT-CORE-001',customer_name:p.name,customer_phone:p.phone,
        customer_email:p.email,customer_message:p.message,status:'NEW',enquiry_type:'GENERAL_ENQUIRY',created_at:new Date().toISOString()};
      return Response.json({accepted:true,enquiryCode:row.enquiry_code,createdAt:row.created_at});
    }
    if(path==='/rest/v1/rpc/public_contact_settings') return Response.json({});
    assert.equal(options.headers.Authorization,'Bearer '+token);
    if(path==='/auth/v1/user') return Response.json(user);
    if(path==='/auth/v1/logout'||path==='/rest/v1/rpc/record_own_login') return Response.json(null);
    if(options.method==='HEAD') return new Response(null,{headers:{'Content-Range':'*/0'}});
    if(path==='/rest/v1/profiles') return Response.json(url.searchParams.has('role')?[]:[profile]);
    if(path==='/rest/v1/products') return Response.json(product?[product]:[]);
    if(path==='/rest/v1/product_media') return Response.json([]);
    if(path==='/rest/v1/rpc/admin_save_catalogue_product'){
      product=sql ? await sql.saveProduct(data) : {
        id:data.p_id,model:product?.model||data.p_changes.model,category_id:data.p_category,
        record:{...product?.record,...data.p_changes,categoryId:data.p_category},is_visible:data.p_visible,
        updated_at:new Date().toISOString()
      };
      return Response.json(product);
    }
    if(path==='/rest/v1/rpc/admin_assign_enquiry'){
      assert.equal(data.p_enquiry_id,row.id);
      assert.equal(data.p_assignee,user.id);
      row=sql?await sql.assign(data):{...row,assigned_to:data.p_assignee};
      return Response.json(row);
    }
    if(path==='/rest/v1/rpc/admin_set_enquiry_follow_up'){
      assert.equal(data.p_enquiry_id,row.id);
      row=sql?await sql.follow(data):{...row,follow_up_at:data.p_follow_up_at};
      return Response.json(row);
    }
    if(path==='/rest/v1/rpc/admin_add_enquiry_note'){
      assert.equal(data.p_enquiry_id,row.id);
      const note=sql ? await sql.addNote(data) : {id:randomUUID(),enquiry_id:row.id,author_id:user.id,note:data.p_note,created_at:new Date().toISOString()};
      notes.unshift(note);
      return Response.json(note);
    }
    if(path==='/rest/v1/enquiry_notes') return Response.json(sql?await sql.notes():notes);
    if(path==='/rest/v1/rpc/admin_dashboard_stats') return Response.json(sql?await sql.stats():{enquiriesTotal:1,new:1,contacted:0,inProgress:0,resolved:0,
      converted:0,closed:0,followUpDue:0,products:0,monthly:[]});
    if(path==='/rest/v1/enquiries') return Response.json(row && !url.searchParams.has('follow_up_at')?[sql?await sql.enquiry():row]:[]);
    if(path==='/rest/v1/rpc/admin_update_enquiry_status'){
      assert.equal(data.p_enquiry_id,row.id);
      if(sql) row=await sql.status(data);
      else row.status=data.p_status;
      return Response.json(row);
    }
    assert.ok(['/rest/v1/admin_activity','/rest/v1/enquiry_notes','/rest/v1/email_outbox','/rest/v1/admin_notifications'].includes(path));
    return Response.json([]);
  };
});
after(async()=>{
  globalThis.fetch=realFetch;
  await local.stop();
  await rm(root,{recursive:true});
});
async function dispatch(req) {
  if (!vercel) return visiontech(req,branchContext);
  const url=new URL(req.url);
  const rule=routes.find(r=>r.dest && new RegExp(r.src).test(url.pathname) && r.has?.[0].value===url.host);
  assert.ok(rule,'No native route for '+url.pathname);
  const rewritten=new URL(url.pathname.replace(new RegExp(rule.src),rule.dest),origin);
  assert.equal(rewritten.pathname,'/api/core');
  for(const [k,v] of url.searchParams) rewritten.searchParams.append(k,v);
  const next=new Request(rewritten,req);
  next.headers.set('x-vercel-forwarded-for','192.0.2.7');
  // Force a fresh function entry point per request, sharing only the test database.
  const handler=await import('../../api/core.js?call='+randomUUID());
  return handler[req.method](next);
}
const request=(path,body,cookie='',source=origin)=>dispatch(new Request(origin+'/api/'+path,{
  method:body?'POST':'GET',headers:{origin:source,cookie,'content-type':'application/json'},
  body:body?JSON.stringify(body):undefined}));
const credentials={email:user.email,password};
test('health is a non-cached same-origin GET with a minimal response and explicit server configuration',async()=>{
  const res=await request('health');
  assert.equal(res.status,200);
  assert.match(res.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await res.json(),{ready:true});
  assert.equal((await request('health',{})).status,404);
  assert.equal((await request('health',null,'','https://other.invalid')).status,403);
  const saved={...config};
  try {
    for (const wrong of [{secretKey:''},{publishableKey:config.secretKey},{rateSecret:' '.repeat(33)},
      {supabaseUrl:'https://other.invalid'}]) {
      Object.assign(config,saved,wrong);
      assert.equal((await request('health')).status,503);
      assert.equal((await request('enquiries',{})).status,503);
    }
  } finally { Object.assign(config,saved); }
});
if (!vercel) test('Netlify rejects production, PRs, missing context and the wrong site on an otherwise valid host',async()=>{
  for (const override of [{deploy:{context:'production'}},{deploy:{context:'deploy-preview'}},
    {deploy:undefined},{site:undefined},{site:{name:'other'}}]) {
    const req=new Request(origin+'/api/enquiries',{method:'POST',headers:{origin}});
    assert.equal((await visiontech(req,{...branchContext,...override})).status,503);
  }
});
if (!vercel) test('Netlify rejects even a matching APP_ORIGIN on the non-branch alias',async()=>{
  config.appOrigin='https://vt-fixture.netlify.app';
  try {
    for (const path of ['health','enquiries','auth/session']) {
      const req=new Request(config.appOrigin+'/api/'+path,{method:path==='enquiries'?'POST':'GET',headers:{origin:config.appOrigin}});
      assert.equal((await dispatch(req)).status,503);
    }
  } finally { config.appOrigin=origin; }
});
test('host rejects misconfiguration, cross-origin access, invalid credentials and unknown roles',async()=>{
  assert.equal((await request('admin/enquiries')).status,401);
  assert.equal((await request('admin/overview')).status,401);
  assert.equal((await request('auth/login',credentials,'','https://other.invalid')).status,403);
  assert.equal((await request('auth/login',{...credentials,password:'wrong'})).status,401);
  assert.equal((await request('enquiries/code',{})).status,404);
  assert.equal((await request('admin/enquiries/'+randomUUID()+'/notes',{})).status,401);
  assert.equal((await request('admin/email-outbox/'+randomUUID()+'/retry',{})).status,404);
  assert.equal((await request('auth/signup',credentials)).status,404);
  profile.role='CUSTOMER';
  try { assert.equal((await request('auth/login',credentials)).status,403); }
  finally {profile.role='ADMIN';}
  const current=config.supabaseUrl;
  config.supabaseUrl='https://other.invalid';
  try {assert.equal((await request('auth/session')).status,503);}
  finally {config.supabaseUrl=current;}
});
if (vercel) test('an unavailable database never produces a contact success receipt',async()=>{
  submissionUnavailable=true;
  try {
    const res=await dispatch(new Request(origin+'/api/enquiries',{method:'POST',
      headers:{origin,'content-type':'application/json','idempotency-key':randomUUID()},
      body:JSON.stringify({name:'Synthetic Customer',phone:'2025550154',enquiryType:'general',
        consent:true,message:'Disposable enquiry to verify a database failure.'})}));
    assert.equal(res.status,502);
    const payload=await res.json();
    assert.equal(payload.accepted,false);
    assert.ok(!payload.enquiryId);
    assert.equal(row,undefined);
  } finally { submissionUnavailable=false; }
});
if (vercel) test('store failure revokes the new Auth grant and never issues a cookie', async()=>{
  const before=revocations;
  storeUnavailable=true;
  try {
    const response=await request('auth/login',credentials);
    assert.equal(response.status,503);
    assert.equal(response.headers.get('set-cookie'),null);
    assert.equal(revocations,before+1);
  } finally { storeUnavailable=false; }
});
test((vercel?'Vercel and simulated REST':'Netlify and loopback Blobs')+' persist across calls, revoke on disable and reject logout replay',async()=>{
  for(const role of ['STAFF','SUPER_ADMIN','ADMIN']){
    profile.role=role;
    const login=await request('auth/login',credentials);
    assert.equal(login.status,200);
    const header=login.headers.get('set-cookie'),cookie=header.split(';')[0];
    assert.match(header,/HttpOnly; Path=\/api; SameSite=Strict; Max-Age=1800; Secure/);
    const body=await login.text();
    for(const value of [token,password,config.secretKey]) assert.equal((body+cookie).includes(value),false);
    assert.equal((await request('auth/session',null,cookie)).status,200);
    assert.equal((await request('auth/logout',{},cookie,'https://other.invalid')).status,403);
    assert.equal((await request('auth/session',null,cookie)).status,200);
    if(role==='STAFF'){
      for(const route of ['admin/staff','admin/products','admin/assignees']) assert.equal((await request(route,null,cookie)).status,403);
      for(const route of ['admin/staff/update','admin/products']) assert.equal((await request(route,{},cookie)).status,403);
      profile.role='ADMIN';
      try {assert.equal((await request('admin/staff',null,cookie)).status,401);}
      finally {profile.role='STAFF';}
    } else if(role==='ADMIN'){
      profile.account_state='DISABLED';
      try {assert.equal((await request('auth/session',null,cookie)).status,403);}
      finally {profile.account_state='ACTIVE';}
    } else {
      assert.equal((await request('auth/logout',{},cookie)).status,200);
    }
    assert.equal((await request('auth/session',null,cookie)).status,401);
    if(vercel) assert.equal(records.size,0);
  }
});
if (!vercel) test('encrypted, origin-bound sessions expire without a renewal race',async()=>{
  const store=getStore({name:'expiry-test',consistency:'strong'});
  let time=Date.now();
  const session=()=>hostedSessions(store,origin,()=>time);
  const id=await session().create({userId:user.id,accessToken:token,expiresAt:time/1000+3600});
  const key=(await store.list()).blobs[0].key;
  assert.ok(!key.includes(id));
  const ciphertext=await store.get(key);
  assert.ok(!Buffer.from(ciphertext,'base64').includes(token));
  assert.equal(await hostedSessions(store,'https://other.invalid').get(id),null);
  assert.equal((await session().get(id)).userId,user.id);
  time+=1800001;
  assert.equal(await session().get(id),null);
  assert.equal(await store.get(key),null);
});
test((vercel?'Vercel':'Netlify')+' packaged HTTPS form, cookie login, dashboard, list, detail, status, refresh and logout in Chromium',{
  skip:!process.env.VT_PLAYWRIGHT_MODULE,timeout:60000
},async t=>{
  if(process.env.VT_ADMIN_DB_DRILL==='1' && !vercel) {
    const {postgresFixture}=await import('./admin-workflow-postgres-local.mjs');
    sql=await postgresFixture(user);
  }
  const site=join(root,'site');
  execFileSync(process.execPath,['services/package-static-site.mjs',site,'--core']);
  const {chromium}=createRequire(import.meta.url)(process.env.VT_PLAYWRIGHT_MODULE);
  const browser=await chromium.launch({executablePath:process.env.VT_BROWSER_EXECUTABLE});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const failures=[];
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Unexpected horizontal page overflow at '+page.viewportSize().width);
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>failures.push(e.name));
  page.on('dialog',dialog=>dialog.accept());
  await page.route('**/*',async route=>{
    const r=route.request(),url=new URL(r.url());
    if(url.origin!==origin) return route.abort();
    if(url.pathname.startsWith('/api/')){
      const res=await dispatch(new Request(url,{method:r.method(),headers:await r.allHeaders(),body:r.postDataBuffer()||undefined}));
      if(res.status>=400 && !(url.pathname==='/api/auth/session' && res.status===401)) failures.push([url.pathname,res.status]);
      return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
    }
    return route.fulfill({path:join(site,url.pathname)}).catch(()=>route.abort());
  });
  await page.goto(origin+'/contact.html');
  await page.getByRole('button',{name:'Send enquiry'}).waitFor();
  await fits();
  await page.fill('#contact-name','Synthetic Customer');
  await page.fill('#contact-phone','2025550154');
  await page.selectOption('#contact-type','general');
  await page.fill('#contact-message','This is an isolated enquiry fixture.');
  await page.check('#contact-consent');
  await page.click('#contact-submit');
  await page.waitForSelector('#contact-form-status.is-success');
  assert.equal(row.customer_email||'','');
  await page.setViewportSize({width:1366,height:900});
  await page.goto(origin+'/admin/index.html');
  await page.fill('#admin-email',user.email);
  await page.fill('#admin-password',password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('heading',{name:'Dashboard overview'}).waitFor();
  await page.reload();
  await page.getByRole('heading',{name:'Dashboard overview'}).waitFor();
  assert.equal(await page.locator('.admin-sidebar a[href="products.html"], .admin-sidebar a[href="staff.html"]').count(),2);
  await fits();
  await page.setViewportSize({width:390,height:844});
  await fits();
  await page.goto(origin+'/admin/enquiries.html');
  await page.waitForSelector('#enquiry-results table');
  await fits();
  await page.fill('input[name=q]',row.enquiry_code);
  await page.selectOption('select[name=status]','NEW');
  const filtered=page.waitForResponse(response=>{
    const url=new URL(response.url());
    return url.pathname==='/api/admin/enquiries' && url.searchParams.get('q')===row.enquiry_code &&
      url.searchParams.get('status')==='NEW';
  },{timeout:6000});
  await page.getByRole('button',{name:'Apply filters'}).click();
  assert.equal((await filtered).status(),200);
  await page.waitForSelector('#enquiry-results table');
  await page.getByText(row.enquiry_code,{exact:true}).first().click();
  await page.getByText(row.customer_message,{exact:true}).waitFor();
  assert.equal(await page.locator('#email-retry, #delete-enquiry').count(),0);
  await page.waitForSelector('[data-field=assign]');
  await fits();
  await page.fill('#note-text','Internal QA follow-up');
  await page.click('#note-form button');
  await page.getByText('Internal QA follow-up',{exact:true}).waitFor();
  await page.selectOption('[data-field=assign]',user.id);
  await page.waitForSelector('[data-field=assign][data-original="'+user.id+'"]');
  await page.reload();
  await page.waitForSelector('[data-field=assign][data-original="'+user.id+'"]');
  const date=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
  await page.fill('#follow-date',date);
  await page.click('#follow-save');
  await page.waitForSelector('#follow-date[value="'+date+'"]');
  await page.selectOption('[data-field=status]','CONTACTED');
  await page.waitForSelector('[data-original=CONTACTED]');
  await page.reload();
  await page.waitForSelector('[data-original=CONTACTED]');
  assert.equal(await page.inputValue('[data-field=assign]'),user.id);
  assert.equal(await page.inputValue('#follow-date'),date);
  await page.getByText('Internal QA follow-up',{exact:true}).waitFor();
  for(const state of ['IN_PROGRESS','RESOLVED','CLOSED']){
    await page.selectOption('[data-field=status]',state);
    await page.waitForSelector('[data-original='+state+']');
    await page.reload();
    await page.waitForSelector('[data-original='+state+']');
  }
  await page.setViewportSize({width:820,height:1024});
  await page.goto(origin+'/admin/products.html');
  await page.click('[data-add]');
  await page.fill('dialog [name=model]','VT-QA-001');
  await page.fill('dialog [name=name]','Isolated test camera');
  await page.fill('dialog [name=brand]','Fixture');
  await page.selectOption('dialog [name=categoryId]','ip-cameras');
  await page.check('dialog [name=visible]');
  await page.click('dialog [type=submit]');
  await page.getByText('Isolated test camera',{exact:true}).waitFor();
  await fits();
  await page.click('[data-edit]');
  await page.fill('dialog [name=name]','Edited test camera');
  await page.click('dialog [type=submit]');
  await page.getByText('Edited test camera',{exact:true}).waitFor();
  await page.click('[data-visibility]');
  await page.getByRole('button',{name:'Restore',exact:true}).waitFor();
  assert.equal(product.is_visible,false);
  await page.click('[data-visibility]');
  await page.getByRole('button',{name:'Delete (archive)',exact:true}).waitFor();
  assert.equal(product.is_visible,true);
  if(sql) await sql.verify();
  await page.goto(origin+'/admin/staff.html');
  await page.waitForSelector('#staff-directory table');
  assert.equal(await page.locator('#invite-form').isVisible(),false);
  await fits();
  await page.click('[data-action=logout]');
  await page.waitForSelector('#admin-email');
  assert.equal((await page.context().cookies()).filter(c=>c.name==='vt_admin_session').length,0);
  assert.equal((await request('admin/enquiries/'+row.id)).status,401);
  assert.deepEqual(failures,[]);
});
