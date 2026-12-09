import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { config } from '../api/config.mjs';
import { inviteStaff } from '../api/staff-service.mjs';
import { invitationRoutes } from '../api/invitation-routes.mjs';
import { sessions } from '../api/session-store.mjs';
import { handleError } from '../api/http.mjs';

const originalConfig = { ...config };
const originalFetch = globalThis.fetch;
const userId = randomUUID();
const expiry = new Date(Date.now() + 60 * 60 * 1000).toISOString();
const baseUser = () => ({
  id:userId, email:'employee@example.invalid', email_confirmed_at:new Date().toISOString(),
  app_metadata:{visiontech_invitation:{requested_at:new Date().toISOString(),expires_at:expiry,completed_at:null}},
  user_metadata:{full_name:'Synthetic Employee'}
});
let profileState = 'ACTIVE';
const requests = [];

function configure() {
  Object.assign(config, {
    supabaseUrl:'http://127.0.0.1:54321', publishableKey:'local-publishable',
    secretKey:'local-service-only', appOrigin:'http://127.0.0.1:5500',
    rateSecret:'local-invitation-test-secret-00000000', production:false,
    staffInvitationTemplateApproved:true, staffInvitationRedirectApproved:true,
    staffInvitationDeliveryApproved:true,
    staffInvitationRedirectUrl:'http://127.0.0.1:5500/admin/accept-invitation.html'
  });
}

async function startFetchMock(handler) {
  requests.length = 0;
  globalThis.fetch = async (url, options = {}) => {
    const target = new URL(url);
    const body = options.body ? JSON.parse(options.body) : undefined;
    requests.push({url:target,options,body});
    return handler(target,options,body);
  };
}

function response(data, status=200) { return Response.json(data,{status}); }

async function invoke(path, {body={}, cookie=''}={}) {
  const req = Readable.from([Buffer.from(JSON.stringify(body))]);
  req.method='POST';
  req.url=path;
  req.headers={origin:config.appOrigin,cookie,'content-type':'application/json'};
  req.socket={remoteAddress:'127.0.0.1'};
  const res = {
    writeHead(status,headers={}) { this.status=status; this.headers=headers; return this; },
    end(text='') { this.text=text; return this; }
  };
  try { await invitationRoutes(req,res,path); }
  catch (error) { handleError(error,req,res); }
  return {status:res.status,headers:res.headers,data:res.text?JSON.parse(res.text):null};
}

test.beforeEach(() => { configure(); profileState='ACTIVE'; requests.length=0; });
test.afterEach(() => { Object.assign(config,originalConfig); globalThis.fetch=originalFetch; });
test('invitation creation uses the exact callback and service-only Auth Admin credentials', async () => {
  let inviteBody, rcpBody;
  await startFetchMock((target,options,body) => {
    assert.equal(options.headers.apikey,config.secretKey);
    assert.equal(options.headers.apikey,'local-service-only');
    assert.equal(options.headers.Authorization,undefined);
    if (target.pathname.endsWith('/admin/users')) return response({users:[]});
    if (target.pathname.endsWith('/invite')) {
      inviteBody=body;
      assert.equal(options.method,'POST');
      return response({id:userId,email:body.email,user_metadata:body.data,app_metadata:{}});
    }
    if (target.pathname.endsWith('/admin/users/'+userId)) return response({id:userId,...body});
    if (target.pathname.endsWith('/rpc/admin_set_staff')) { rcpBody=body; return response(null); }
    if (target.pathname.endsWith('/admin_activity')) return response(null,201);
    throw new Error('Unexpected mocked provider operation');
  });
  const result=await inviteStaff(
    {user:{id:randomUUID(),email:'admin@example.invalid'},profile:{role:'SUPER_ADMIN'}},
    {fullName:'Synthetic Employee',email:'employee@example.invalid',role:'ADMIN',confirm:true}
  );
  assert.equal(result.invited,true);
  const inviteRequest=requests.find(item=>item.url.pathname.endsWith('/invite'));
  assert.equal(inviteRequest.url.searchParams.get('redirect_to'),config.staffInvitationRedirectUrl);
  assert.equal(inviteBody.email,'employee@example.invalid');
  assert.equal(inviteBody.data.full_name,'Synthetic Employee');
  assert.match(inviteBody.data.visiontech_invite_nonce,/^[0-9a-f-]{36}$/i);
  assert.equal(Object.hasOwn(inviteBody,'password'),false);
  assert.deepEqual(rcpBody,{p_actor:requests.find(x=>x.url.pathname.endsWith('/admin_activity')).body.actor_id,
    p_target:userId,p_role:'ADMIN',p_state:'ACTIVE',p_name:'Synthetic Employee',p_email:'employee@example.invalid'});
  assert.equal(requests.some(item=>JSON.stringify(item.body ?? null).includes(config.secretKey)),false);
});

test('duplicate email and duplicate signed-in administrator are rejected before invite creation', async () => {
  await startFetchMock(target => target.pathname.endsWith('/admin/users') ?
    response({users:[{id:randomUUID(),email:'employee@example.invalid'}]}) :
    response({},404));
  await assert.rejects(inviteStaff(
    {user:{id:randomUUID(),email:'admin@example.invalid'},profile:{role:'SUPER_ADMIN'}},
    {fullName:'Employee',email:'employee@example.invalid',role:'STAFF',confirm:true}
  ),error=>error.status===409);
  assert.equal(requests.some(item=>item.url.pathname.endsWith('/invite')),false);
  requests.length=0;
  await assert.rejects(inviteStaff(
    {user:{id:userId,email:' Admin@Example.Invalid '},profile:{role:'SUPER_ADMIN'}},
    {fullName:'Admin',email:'admin@example.invalid',role:'STAFF',confirm:true}
  ),error=>error.status===409);
  assert.equal(requests.length,0);
});

test('invalid callback configuration keeps email sending closed', async () => {
  config.staffInvitationRedirectUrl='https://elsewhere.example.invalid/accept';
  await startFetchMock(() => { throw new Error('Auth must not be contacted'); });
  await assert.rejects(inviteStaff(
    {user:{id:randomUUID(),email:'admin@example.invalid'},profile:{role:'SUPER_ADMIN'}},
    {fullName:'Employee',email:'employee@example.invalid',role:'STAFF',confirm:true}
  ),error=>error.status===503&&error.code==='INVITATION_NOT_CONFIGURED');
  assert.equal(requests.length,0);
});

test('unauthorized STAFF cannot request an invitation', async () => {
  await startFetchMock(() => { throw new Error('Auth must not be contacted'); });
  await assert.rejects(inviteStaff(
    {user:{id:randomUUID(),email:'staff@example.invalid'},profile:{role:'STAFF'}},
    {fullName:'Employee',email:'employee@example.invalid',role:'STAFF',confirm:true}
  ),error=>error.status===403);
  assert.equal(requests.length,0);
});

test('verified invite sets a password and completes without granting a browser-supplied role', async () => {
  const password='synthetic-private-password-never-logged';
  let authUser=baseUser(), savedProfile;
  await startFetchMock((target,options,body) => {
    if(target.pathname.endsWith('/verify')) {
      assert.deepEqual(body,{type:'invite',token_hash:'a'.repeat(64)});
      return response({access_token:'fixture-access',refresh_token:'fixture-refresh',
        expires_in:600,user:authUser});
    }
    if(target.pathname==='/auth/v1/user' && options.method==='GET') return response(authUser);
    if(target.pathname==='/rest/v1/profiles') return response([{
      id:userId,full_name:'Synthetic Employee',notification_email:'employee@example.invalid',
      role:'STAFF',account_state:profileState
    }]);
    if(target.pathname==='/rest/v1/admin_activity') return response(null,201);
    if(target.pathname==='/auth/v1/user' && options.method==='PUT') {
      assert.deepEqual(body,{password}); return response(authUser);
    }
    if(target.pathname==='/auth/v1/admin/users/'+userId && options.method==='PUT') {
      savedProfile=body.app_metadata.visiontech_invitation;
      return response({id:userId});
    }
    if(target.pathname==='/auth/v1/logout') return response({});
    throw new Error('Unexpected mocked provider operation');
  });

  const verified=await invoke('/api/auth/invitation-verify',{body:{tokenHash:'a'.repeat(64)}});
  assert.equal(verified.status,200);
  assert.equal(verified.data.invitationReady,true);
  const cookie=[].concat(verified.headers['Set-Cookie']||[]).find(value=>value.startsWith('vt_invite_session=')).split(';')[0];
  const completed=await invoke('/api/auth/invitation-complete',{cookie,body:{password,role:'SUPER_ADMIN'}});
  assert.equal(completed.status,200);
  assert.equal(completed.data.completed,true);
  assert.ok(savedProfile.completed_at);
  assert.equal(requests.some(item=>item.url.pathname.endsWith('/rpc/admin_set_staff')),false);
  assert.ok(completed.headers['Set-Cookie'].some(value=>value.startsWith('vt_invite_session=;')));
  const providerCallsAfterCompletion=requests.length;
  const replay=await invoke('/api/auth/invitation-complete',{cookie,body:{password}});
  assert.equal(replay.status,401);
  assert.equal(requests.length,providerCallsAfterCompletion);
});

test('expired invite and disabled profile cannot finish password setup', async () => {
  let authUser=baseUser();
  await startFetchMock((target,options,body) => {
    if(target.pathname==='/auth/v1/user') return response(authUser);
    if(target.pathname==='/rest/v1/profiles') return response([{
      id:userId,role:'STAFF',account_state:profileState
    }]);
    throw new Error('The setup must be rejected before any password or audit write');
  });
  const expiredSession=sessions.create({userId,accessToken:'expired-access',refreshToken:'expired-refresh',
    expiresAt:Date.now()/1000+300},'invite');
  authUser.app_metadata.visiontech_invitation.expires_at=new Date(Date.now()-1000).toISOString();
  const expired=await invoke('/api/auth/invitation-complete',{cookie:'vt_invite_session='+expiredSession,
    body:{password:'synthetic-private-password'}});
  assert.equal(expired.status,401);
  assert.equal(requests.some(item=>item.url.pathname==='/auth/v1/user'&&item.options.method==='PUT'),false);
  sessions.delete(expiredSession);

  authUser=baseUser();
  profileState='DISABLED';
  const disabledSession=sessions.create({userId,accessToken:'disabled-access',refreshToken:'disabled-refresh',
    expiresAt:Date.now()/1000+300},'invite');
  const disabled=await invoke('/api/auth/invitation-complete',{cookie:'vt_invite_session='+disabledSession,
    body:{password:'synthetic-private-password'}});
  assert.equal(disabled.status,403);
  assert.equal(requests.some(item=>item.url.pathname==='/auth/v1/user'&&item.options.method==='PUT'),false);
  sessions.delete(disabledSession);
});

test('missing or malformed invitation credentials fail before Auth access', async () => {
  await startFetchMock(() => { throw new Error('Auth must not be contacted'); });
  assert.equal((await invoke('/api/auth/invitation-verify',{body:{tokenHash:'short'}})).status,401);
  assert.equal((await invoke('/api/auth/invitation-complete',{body:{password:'synthetic-private-password'}})).status,401);
  assert.equal(requests.length,0);
});
