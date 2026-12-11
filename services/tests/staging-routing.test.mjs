import test from 'node:test';
import assert from 'node:assert/strict';
import { stagingRoutes, deploymentRoutes, config as vercelConfig } from '../../vercel.mjs';
import { config, publicDatabaseReady } from '../api/config.mjs';

const env={VERCEL_ENV:'preview',VISIONTECH_STAGING_PROJECT_REF:'fszrsispjxunckknphaw',
  VISIONTECH_STAGING_API_ORIGIN:'https://api.example.invalid',VISIONTECH_STAGING_SITE_ORIGIN:'https://preview.example.invalid'};
test('public functions on a Vercel preview reject a database target mismatch before connecting',()=>{
  const mode=process.env.VERCEL_ENV, saved={...config};
  try {
    process.env.VERCEL_ENV='preview';config.publishableKey='fixture';
    config.supabaseUrl='https://unrelated.example.invalid';
    assert.equal(publicDatabaseReady(),false);
    config.supabaseUrl='https://fszrsispjxunckknphaw.supabase.co';
    assert.equal(publicDatabaseReady(),true);
    process.env.VERCEL_ENV='production';
    assert.equal(publicDatabaseReady(),false);
  } finally {
    Object.assign(config,saved);
    if (mode===undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV=mode;
  }
});

test('the platform config pins private requests and replaces the upstream credential at the edge',()=>{
  assert.equal(vercelConfig.outputDirectory,'dist');
  const routes = deploymentRoutes(env);
  const host = new URL(env.VISIONTECH_STAGING_SITE_ORIGIN).host;
  function match(path, hostname) {
    return routes.find(rule => rule.dest && new RegExp(rule.src).test(path) &&
      (!rule.has || rule.has[0].value === hostname));
  }
  const paths = ['auth/login','auth/session','auth/logout','admin/overview','admin/enquiries',
    'admin/staff','admin/activity','admin/products/images','admin/notifications','admin/services',
    'admin/settings','admin/email-outbox/summary','enquiries','enquiries/code','health','public/product-images/id'];
  for (const suffix of paths) {
    const path = '/api/'+suffix;
    const route = match(path,host);
    assert.equal(path.replace(new RegExp(route.src),route.dest),env.VISIONTECH_STAGING_API_ORIGIN+path);
    assert.deepEqual(route.transforms,[{type:'request.headers',op:'set',target:{key:'x-visiontech-ingress'},
      args:'$STAGING_INGRESS_SECRET',env:['STAGING_INGRESS_SECRET']}]);
    assert.equal(match(path,'unapproved.invalid').dest,'/api/staging-unavailable');
  }
  for(const path of ['products','services','contact-settings']) assert.equal(match('/api/public/'+path,host),undefined);
});
test('preview forwards only specified route families on the exact staging host',()=>{
  const rules=stagingRoutes(env).filter(r=>r.has);
  assert.deepEqual(rules.map(r=>r.source),['/api/auth/:path*','/api/admin/:path*','/api/enquiries','/api/enquiries/code','/api/health','/api/public/product-images/:id']);
  for(const route of rules) {
    assert.equal(route.destination,env.VISIONTECH_STAGING_API_ORIGIN+route.source);
    assert.deepEqual(route.has,[{type:'host',value:'preview.example.invalid'}]);
  }
});
test('missing configuration or production cannot forward to staging; invalid preview origin or ref fails build',()=>{
  for(const e of [{},{...env,VERCEL_ENV:'production'}]) assert.ok(stagingRoutes(e).every(r=>r.destination==='/api/staging-unavailable'));
  for(const override of [{VISIONTECH_STAGING_API_ORIGIN:env.VISIONTECH_STAGING_SITE_ORIGIN},{VISIONTECH_STAGING_API_ORIGIN:'http://api.example.invalid'},{VISIONTECH_STAGING_PROJECT_REF:'wrong'}]) {
    assert.throws(()=>stagingRoutes({...env,...override}));
  }
});

test('only the configured preview can proxy published photographs to private Storage delivery',()=>{
  const photo = '/api/public/product-images/:id';
  const rules = stagingRoutes(env).filter(rule => rule.source === photo);
  assert.equal(rules.length, 2);
  assert.equal(rules[0].destination, env.VISIONTECH_STAGING_API_ORIGIN + photo);
  assert.deepEqual(rules[1], {source:photo, destination:'/api/staging-unavailable'});
  assert.deepEqual(stagingRoutes({VERCEL_ENV:'preview'}).filter(rule => rule.source === photo), [rules[1]]);
  assert.equal(stagingRoutes({...env, VERCEL_ENV:'production'}).some(rule => rule.source === photo), false);
});
