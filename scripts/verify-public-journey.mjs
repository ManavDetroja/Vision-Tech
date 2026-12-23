// Local-only Chrome regression suite. No request can leave the preview.
// node scripts/verify-public-journey.mjs [preview port] [path to playwright]
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.argv[3] || 'playwright');
const base='http://127.0.0.1:'+Number(process.argv[2]||8767)+'/';
const out='reports/ultimate-visual/';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const stats=[], errors=new Set(), expected=new Set(), checks=[];
const pilot='CP-UNC-DA21L3C-Q';
const pages={home:'index.html?measure=scene',catalogue:'products.html',product:'product-details.html?model='+pilot,services:'services.html?measure=scene',about:'about.html',contact:'contact.html'};
const capture=(page,name,fullPage=false)=>page.screenshot({path:out+name+'.png',fullPage});
const record=(msg)=>{checks.push(msg);console.log(msg);};
async function localPage(width, mock) {
  const page=await browser.newPage({viewport:{width,height:width===390?844:900},hasTouch:width<600,isMobile:width<600,serviceWorkers:'block'});
  page.setDefaultTimeout(10000);
  await page.route('**/*',route=>{
    const req=route.request(), url=new URL(req.url());
    if(req.url()===base+'api/health' && req.method()==='GET') return route.fulfill({json:{ready:Boolean(mock)}});
    if(mock && req.url()===base+'api/enquiries' && req.method()==='POST') return mock(route);
    if(req.url().startsWith(base) && req.method()==='GET') return route.continue();
    errors.add('Blocked outgoing '+req.method()+' '+url.pathname);
    return route.abort();
  });
  page.on('pageerror',err=>errors.add(err.message));
  page.on('console',msg=>{
    if(msg.type()!=='error')return;
    const path=msg.location().url;
    if(path.startsWith(base+'api/public/') && msg.text().includes('404')) expected.add(path);
    else if(mock && path.endsWith('/api/enquiries')) expected.add('Synthetic failing enquiry');
    else errors.add(msg.text().slice(0,200));
  });
  page.on('response',r=>{
    if(r.status()>=400 && !r.url().startsWith(base+'api/public/') && !(mock && r.url().endsWith('/api/enquiries'))) errors.add(r.status()+' '+r.url());
  });
  page.on('requestfailed',r=>{if(r.failure()?.errorText!=='net::ERR_ABORTED')errors.add(r.failure()?.errorText+' '+r.url())});
  await page.addInitScript(()=>{
    window.layoutShift=0;
    new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.layoutShift+=e.value}).observe({type:'layout-shift',buffered:true});
  });
  return page;
}
async function testEnquiry(width) {
  const requests=[];
  let respond;
  const page=await localPage(width,async route=>{
    requests.push({body:route.request().postDataJSON(),key:route.request().headers()['idempotency-key']});
    await new Promise(resolve=>{respond=async(status,json)=>{await route.fulfill({status,json,headers:{'Access-Control-Allow-Origin':new URL(base).origin}});resolve()};});
  });
  await page.goto(base+'contact.html');
  const field=name=>page.locator('#contact-'+name);
  const submit=field('submit'),status=field('form-status');
  await submit.click();
  assert.equal(await page.locator('[aria-invalid=true]').count(),5);
  assert.ok(await field('name').evaluate(el=>document.activeElement===el));
  await field('name').fill('X');
  await field('phone').fill('123');
  await field('message').fill('short');
  await field('email').fill('bad-email');
  await field('type').selectOption('repair');
  await submit.click();
  assert.equal(await page.locator('[aria-invalid=true]').count(),6);
  assert.equal(requests.length,0);
  await page.waitForTimeout(550);
  await capture(page,'validation-'+width);
  await field('name').fill('Synthetic UI Test');
  await field('phone').fill('+1 202 555 0143');
  await field('message').fill('Synthetic frontend presentation only. No real customer.');
  await field('email').fill('unreachable@example.invalid');
  await field('service').fill('Synthetic service form test');
  await field('consent').check();
  for(const [step,code,body] of [
    ['error',503,{error:'Synthetic test response. Please retry.'}],
    ['unconfirmed',200,{accepted:true}],
    ['success',201,{accepted:true,enquiryId:'MOCK-ONLY-001',savedAt:'2025-01-02T12:00:00.000Z'}]
  ]) {
    const index=requests.length;
    const sent=page.waitForRequest(r=>r.method()==='POST');
    await submit.click();
    await sent;
    await page.locator('.contact-form-status.is-pending').waitFor();
    assert.ok(await submit.isDisabled());
    await page.locator('form#contact-enquiry-form').evaluate(form=>form.requestSubmit());
    await page.waitForTimeout(140);
    assert.equal(requests.length,index+1);
    assert.equal(await status.evaluate(el=>el.closest('form').getAttribute('aria-busy')),'true');
    if(!index)await capture(page,'mock-pending-'+width);
    assert.deepEqual(Object.keys(requests[index].body).sort(),['consent','email','enquiryType','message','name','phone','productModel','serviceRequirement','website']);
    assert.equal(requests[index].body.consent,true);
    assert.equal(requests[index].body.enquiryType,'repair');
    assert.ok(requests[index].key);
    assert.equal(requests[index].key,requests[0].key);
    await respond(code,body);
    const success=step==='success';
    await page.locator('.contact-form-status.is-'+(success?'success':'error')).waitFor();
    assert.equal(await field('name').inputValue(),success?'':'Synthetic UI Test');
    assert.equal((await status.textContent()).includes('MOCK-ONLY-001'),success);
    assert.ok(await submit.isEnabled());
    await page.waitForTimeout(500);
    await capture(page,'mock-'+step+'-'+width);
    if (!success) {
      assert.ok(await field('retry').isVisible());
      await field('retry').click();
      await page.waitForSelector('#contact-retry',{state:'hidden'});
      await page.waitForFunction(()=>document.querySelector('#contact-submit')?.textContent==='Send enquiry');
      assert.equal(await field('name').inputValue(),'Synthetic UI Test');
    }
  }
  await page.close();
  record(width+' required/invalid/conditional fields, pending, duplicate suppression, 503, incomplete 200, retry key, confirmed-shape 201 UI with mock only');
}
async function inspect(width, key, path) {
  const page=await localPage(width);
  const selector=key==='home'?'.space-tabs button':key==='services'?'.service-overview-card':key==='catalogue'?'.catalogue-card':key==='product'?'#detail-title':key==='about'?'.about-area-card':'#contact-submit:enabled';
  await page.goto(base+path);
  await page.locator(selector).first().waitFor();
  await page.waitForLoadState('load');
  if(key==='home')await page.locator('.scene-ready').waitFor();
  if(key==='home') {
    await page.waitForTimeout(510);
    await capture(page,'entrance-'+width);
    await page.waitForTimeout(1600);
  }else await page.waitForTimeout(850);
  const stat=await page.evaluate(()=>{
    const nav=performance.getEntriesByType('navigation')[0];
    const resources=performance.getEntriesByType('resource');
    return {load:Math.round(nav.loadEventEnd),fcp:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime),
      KiB:Math.round((nav.transferSize+resources.reduce((s,e)=>s+e.transferSize,0))/1024),
      requests:1+resources.length,cls:+window.layoutShift.toFixed(4),
      first3d:Math.round(performance.getEntriesByName('vision-hero-first-frame')[0]?.startTime)||null,
      frames:performance.getEntriesByName('vision-scene-submit').length,
      avgSubmit:+(performance.getEntriesByName('vision-scene-submit').reduce((s,e)=>s+e.duration,0)/(performance.getEntriesByName('vision-scene-submit').length||1)).toFixed(2)};
  });
  Object.assign(stat,{key,width});
  stats.push(stat);
  await capture(page,'preview-'+key+'-'+width);
  assert.equal(await page.locator('h1').count(),1);
  assert.equal(await page.locator('.theme-toggle').count(),0);
  assert.equal(await page.locator('img:not([alt]), input:not([type=hidden]):not([aria-label]):not([id]), button:not([aria-label]):empty').count(),0);
  assert.ok(await page.locator('a.skip-link').count());
  const paths=await page.locator('header nav a, footer nav a, main a').evaluateAll(links=>links.filter(link=>link.origin===location.origin).map(link=>link.pathname));
  assert.ok(paths.every(path=>['/','/index.html','/products.html','/product-details.html','/services.html','/about.html','/contact.html'].includes(path)),key+' internal links');
  stat.localLinks=paths.length;
  const region=await page.evaluate(()=>({height:innerHeight,full:document.documentElement.scrollHeight}));
  const jump=y=>page.evaluate(top=>window.scrollTo({top,behavior:'instant'}),y);
  for(let pos=0;pos<region.full;pos+=region.height*.72){
    await jump(pos);
    await page.waitForTimeout(90);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),key+' overflow');
  }
  await page.waitForTimeout(760);
  await capture(page,'end-'+key+'-'+width);
  if(key==='home'){
    const count=()=>page.evaluate(()=>performance.getEntriesByName('vision-scene-submit').length);
    const offscreen=await count();
    await page.waitForTimeout(400);
    assert.equal(await count(),offscreen);
    assert.ok(offscreen<600 && stat.frames>1);
    stat.offscreenSamples=offscreen;
    const art=page.locator('#home-equipment');
    await art.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await page.waitForTimeout(1150);
    await capture(page,'studio-'+width);
    stat.photoWebGL=await page.locator('.scene-rendering canvas').count()===1;
    const model=()=>page.locator('.showroom-actions a').first().getAttribute('href');
    const first=await model();
    await page.locator('[data-next]').click();
    await page.waitForTimeout(270);
    await capture(page,'switch-'+width);
    await page.waitForTimeout(900);
    assert.notEqual(await model(),first);
    await page.locator('[data-prev]').click();
    await page.waitForTimeout(1050);
    assert.equal(await model(),first);
    await page.locator('[data-inspect]').click();
    await page.locator('.showroom-dialog [data-zoom]').click();
    await page.locator('.showroom-dialog [data-close]').click();
    const swipeArea = page.locator('[data-art]');
    await swipeArea.scrollIntoViewIfNeeded();
    const box=await swipeArea.boundingBox();
    const x=box.x+box.width*.64,y=box.y+box.height*.55;
    if(width===390){
      const cdp=await page.context().newCDPSession(page);
      for (const [type,offset] of [['touchStart',0],['touchMove',24],['touchMove',98],['touchEnd',0]]) {
        await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x-offset,y}]});
      }
      await cdp.detach();
    } else {
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x-126,y,{steps:8});
      await page.mouse.up();
    }
    await page.waitForTimeout(1100);
    assert.notEqual(await model(),first);
    await page.locator('[data-prev]').click();
    await page.waitForTimeout(1000);
    await page.locator('[data-space="1"]').click();
    assert.equal(await page.locator('[data-space="1"]').getAttribute('aria-pressed'),'true');
    await page.locator('[data-space="0"]').click();
  }
  if(key==='services'){
    await page.locator('.installation-view').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await page.locator('.installation-view.scene-ready').waitFor();
    await page.waitForTimeout(1600);
    await capture(page,'installation-'+width);
  }
  for (const section of await page.locator('[data-reveal]').all()) {
    if (await section.evaluate(el=>el.classList.contains('is-revealed'))) continue;
    await section.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await page.waitForTimeout(90);
  }
  await jump(0);
  await page.waitForTimeout(780);
  if(key!=='product') await capture(page,'full-'+key+'-'+width,true);
  if(key==='home'||key==='services'){
    const canvas=page.locator('[data-cinema-model] canvas');
    await page.locator('[data-cinema-model]').scrollIntoViewIfNeeded();
    await canvas.waitFor();
    await page.waitForTimeout(600);
    const before=await canvas.screenshot();
    await page.locator('[data-model-rotate]').click();
    await page.waitForTimeout(720);
    assert.ok(!before.equals(await canvas.screenshot()));
    await capture(page,'rotated-'+key+'-'+width);
    const bounds=await canvas.boundingBox();
    await page.mouse.move(bounds.x+bounds.width*.4,bounds.y+bounds.height*.5);
    await page.mouse.down();
    await page.mouse.move(bounds.x+bounds.width*.73,bounds.y+bounds.height*.5,{steps:8});
    await page.mouse.up();
    await page.waitForTimeout(600);
    await capture(page,'dragged-'+key+'-'+width);
    await canvas.press('ArrowRight');
    await page.locator('[data-model-reset]').click();
  }
  if(key==='services'){
    for(const link of await page.locator('.service-overview-card').all()) {
      await link.click();
      const hash=await link.getAttribute('href');
      assert.equal(await page.locator('.service-detail-card:visible').count(),1);
      assert.equal(await page.locator('.service-detail-card:visible').getAttribute('id'),hash.slice(1));
      assert.ok((await page.locator('.service-detail-card:visible .service-enquiry-link').getAttribute('href')).includes(hash.slice(1)));
    }
    await page.locator('.service-faq-item summary').nth(1).click();
    assert.ok(await page.locator('.service-faq-item').nth(1).evaluate(el=>el.open));
    await page.locator('a[href="#cctv-installation"]').first().click();
    await page.locator('.service-detail-card:visible .service-enquiry-link').click();
    await page.waitForSelector('#contact-service:required');
    assert.ok(await page.locator('#contact-service').inputValue());
  }
  if(key==='about') {
    await page.locator('.about-area-card summary').nth(1).click();
    assert.ok(await page.locator('.about-area-card').nth(1).evaluate(el=>el.open));
  }
  await page.close();
  record(width+' '+key+' viewport, scroll, landmarks, labels and page interactions');
}
async function fallback() {
  const page=await localPage(390);
  await page.addInitScript(()=>Object.defineProperty(window,'WebGL2RenderingContext',{value:undefined}));
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(base+pages.home);
  await page.locator('.space-tabs button').first().waitFor();
  await page.waitForTimeout(950);
  assert.equal(await page.locator('.scene-ready').count(),0);
  assert.equal(await page.evaluate(()=>document.getAnimations().length),0);
  await capture(page,'fallback-390');
  await page.locator('.nav-toggle').click();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.nav-toggle').getAttribute('aria-expanded'),'false');
  for(const dest of ['products','services','about','contact','index']){
    await page.locator('.nav-toggle').tap();
    await page.locator('#primary-menu a[href$="'+dest+'.html"]').tap();
    await page.waitForURL(base+dest+'.html');
    await page.locator('h1').first().waitFor();
  }
  await page.locator('footer a[href$="services.html#cctv-maintenance"]').tap();
  await page.locator('#cctv-maintenance:visible').waitFor();
  await page.close();
  record('Reduced motion, WebGL disabled, mobile menu Escape, all header routes and footer deep link');
}
try{
  for(const width of [390,1440]) {
    for (const [key,path] of Object.entries(pages)){
      try{await inspect(width,key,path)}catch(e){errors.add(width+' '+key+' '+e.stack.slice(0,350)); console.error([...errors].at(-1))}
    }
    try{await testEnquiry(width)}catch(e){errors.add(width+' form '+e.stack.slice(0,350));console.error([...errors].at(-1))}
  }
  await fallback();
}finally{
  await browser.close();
  await writeFile(out+'measurements.json',JSON.stringify({stats,checks,expected:[...expected],errors:[...errors]},null,2));
  console.log('Expected', [...expected], 'Unexpected', [...errors]);
}
assert.equal(errors.size,0);
