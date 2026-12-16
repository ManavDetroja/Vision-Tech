// Run the existing end-to-end suite against the Vercel Web handler and REST store.
import './core-host.test.mjs?vercel';
import test from 'node:test';
import assert from 'node:assert/strict';
import { vercelDatabase } from '../api/vercel-target.mjs';
import { vercelSessionStore } from '../api/vercel-session-store.mjs';
import { GET } from '../../api/core.js';

test('Vercel production and trusted Preview have different pinned databases and exact origins',async()=>{
  const {deploymentRoutes}=await import('../../vercel.mjs');
  const server={SUPABASE_PUBLISHABLE_KEY:'fixture-only', SUPABASE_SECRET_KEY:'private-fixture-only',
    RATE_LIMIT_HASH_SECRET:'synthetic'.repeat(4),EMAIL_PROVIDER:'disabled',NOTIFICATION_WORKER_ENABLED:'false'};
  const trusted={...server,VISIONTECH_CORE_API:'enabled',VERCEL_ENV:'preview',VERCEL_BRANCH_URL:'vt-test.vercel.app',
    VERCEL_GIT_COMMIT_REF:'feature/visiontech-staging-infrastructure',APP_ORIGIN:'https://vt-test.vercel.app',
    SUPABASE_URL:'https://fszrsispjxunckknphaw.supabase.co'};
  const live={...server,VISIONTECH_CORE_API:'enabled',VERCEL_ENV:'production',APP_ORIGIN:'https://vision-tech-chi.vercel.app',
    SUPABASE_URL:'https://lykktomzwupfzxvovubo.supabase.co'};
  for (const env of [trusted,live]) {
    assert.equal(vercelDatabase(env),env.SUPABASE_URL);
    const routes=deploymentRoutes(env);
    assert.ok(routes.some(r=>r.dest==='/api/core?__vt=$1'));
    for(const field of ['SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_PUBLISHABLE_KEY','RATE_LIMIT_HASH_SECRET']){
      assert.ok(!JSON.stringify(routes).includes(env[field]));
      assert.throws(()=>deploymentRoutes({...env,[field]:''}));
    }
    assert.throws(()=>deploymentRoutes({...env,NOTIFICATION_WORKER_ENABLED:'true'}));
    assert.throws(()=>deploymentRoutes({...env,EMAIL_PROVIDER:'resend'}));
    assert.throws(()=>deploymentRoutes({...env,VISIONTECH_STAGING_API_ORIGIN:'https://api.example.invalid'}));
    assert.equal(vercelDatabase({...env,VISIONTECH_CORE_API:''}),null);
  }
  for (const env of [{...trusted,SUPABASE_URL:live.SUPABASE_URL},{...live,SUPABASE_URL:trusted.SUPABASE_URL},
    {...trusted,VERCEL_GIT_COMMIT_REF:'untrusted'},{...live,APP_ORIGIN:trusted.APP_ORIGIN},
    {...trusted,APP_ORIGIN:live.APP_ORIGIN,VERCEL_BRANCH_URL:new URL(live.APP_ORIGIN).host}]) {
    assert.throws(()=>deploymentRoutes(env));
  }
});

test('Vercel rejects the wrong origin, spoofed IP source, route ambiguity and unconstrained deletes',async()=>{
  const origin=process.env.APP_ORIGIN;
  assert.equal((await GET(new Request('https://other.invalid/api/auth/session'))).status,503);
  assert.equal((await GET(new Request(origin+'/api/auth/session',{headers:{'x-forwarded-for':'192.0.2.1'}}))).status,503);
  const get=path=>GET(new Request(origin+path,{headers:{'x-vercel-forwarded-for':'192.0.2.1'}}));
  assert.equal((await get('/api/auth/session')).status,401);
  const host=new URL(origin).host;
  const proxy=(forwarded,proto)=>GET(new Request('http://'+host+'/api/core?__vt=auth/session',{
    headers:{'x-vercel-forwarded-for':'192.0.2.1','x-forwarded-host':forwarded,'x-forwarded-proto':proto}
  }));
  assert.equal((await proxy(host,'https')).status,401);
  assert.equal((await proxy(host,'http')).status,503);
  assert.equal((await proxy('other.invalid','https')).status,503);
  assert.equal((await get('/api/core?__vt=auth/session&__vt=admin/enquiries')).status,400);
  assert.equal((await get('/api/core?__vt=../admin/enquiries')).status,404);
  assert.equal((await get('/api/core?__vt=admin/email-outbox')).status,404);
  await assert.rejects(vercelSessionStore().delete(''),/Invalid session key/);
});
