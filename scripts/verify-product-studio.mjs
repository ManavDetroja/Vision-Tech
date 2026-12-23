// Frontend-only regression checks. Serve the source tree on loopback before running.
// node scripts/verify-product-studio.mjs [port] [path-to-playwright]
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.argv[3] || 'playwright');
const base = 'http://127.0.0.1:' + Number(process.argv[2] || 8767) + '/';
const out = 'reports/ultimate-visual/';
const products = JSON.parse(await readFile('js/data/products.json', 'utf8'));
const pilot = 'CP-UNC-DA21L3C-Q';
const heights = {375:812,390:844,430:932,768:1024,1366:768,1440:900,1920:1080};
const errors = new Set(), missing = new Set();
const studioRequests = [];
const detailURL = model => base + 'product-details.html?model=' + encodeURIComponent(model);
const modelOf = url => new URL(url,base).searchParams.get('model');
const browser = await chromium.launch({ channel:'chrome', headless:true });

async function pageFor(width) {
  const page = await browser.newPage({
    viewport:{width, height:heights[width]}, isMobile:width <= 768, hasTouch:width <= 768
  });
  page.setDefaultTimeout(9000);
  await page.route('**/*', route => route.request().url().startsWith(base) && route.request().method()==='GET' ? route.continue() : route.abort());
  page.on('pageerror', error => errors.add(error.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const url = message.location().url;
    if ((url?.startsWith(base + 'api/public/') || url===base+'api/health') && message.text().includes('404')) missing.add(url);
    else errors.add(message.text() + ' ' + url);
  });
  page.on('request', request => {
    if (request.url().includes('/images/hero/studio/')) studioRequests.push([page.url(),request.url()]);
    if (request.method() !== 'GET') errors.add('Unexpected ' + request.method());
  });
  return page;
}

async function noOverflow(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, page.url());
}

async function capture(page,name) {
  await noOverflow(page);
  await page.screenshot({path:out+name+'.png'});
}

async function verifyCatalogue(page, width) {
  await page.goto(base + 'products.html');
  const cards = page.locator('.catalogue-card');
  await cards.first().waitFor();
  const models = () => cards.locator('.card-model strong').allTextContents();
  assert.deepEqual(await models(), products.map(p=>p.model));
  assert.equal(await page.locator('#showroom-empty').isVisible(),false);
  assert.equal(await page.locator('#product-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),
    width <= 768 ? 2 : 4);
  await page.waitForTimeout(480);
  await capture(page,'catalogue-'+width);
  if (width===390 || width===1440) {
    for (const card of await cards.all()) await card.scrollIntoViewIfNeeded();
    await page.evaluate(() => Promise.all([...document.querySelectorAll('.catalogue-card img')].map(im=>im.decode())));
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.waitForTimeout(480);
    await page.screenshot({path:out+'grid-'+width+'.png',fullPage:true});
  }
  const search = page.locator('#product-search');
  await search.fill(pilot.toLowerCase());
  assert.deepEqual(await models(),[pilot]);
  await search.fill('dual light');
  assert.deepEqual(await models(),products.filter(p=>/dual light/i.test(p.officialName || p.name)).map(p=>p.model));
  await search.fill('no-such-camera');
  assert.equal(await cards.count(),0);
  assert.ok(await page.locator('#showroom-empty').isVisible());
  await search.fill('');
  for (const category of new Set(products.map(p=>p.categoryId))) {
    await page.locator('[data-category="'+category+'"]').click();
    const expected = products.filter(p=>p.categoryId===category).map(p=>p.model);
    assert.deepEqual(await models(), expected);
    assert.equal(await page.locator('#result-count').innerText(),expected.length+' of '+products.length+' models');
  }
  await page.locator('[data-category="ip-cameras"]').click();
  if(width<=768) await page.locator('.mobile-filter-toggle').tap();
  await page.selectOption('#subcategory-filter','Dome Cameras');
  await page.selectOption('#resolution-filter','2');
  assert.deepEqual(await models(),products.filter(p=>p.categoryId==='ip-cameras' && p.subcategory==='Dome Cameras' && p.resolutionMp===2).map(p=>p.model));
  await page.selectOption('#sort-filter','za');
  assert.deepEqual(await models(),(await models()).sort((a,b)=>b.localeCompare(a)));
  if(width===390) await capture(page,'filters-390');
  await page.locator('.clear-filters').click();
  assert.deepEqual(await models(),products.map(p=>p.model));
  if(width<=768) {
    await page.locator('.mobile-filter-toggle').tap();
    await page.locator('.nav-toggle').tap();
    await page.waitForTimeout(230);
    if(width===390) await capture(page,'menu-390');
    await page.locator('#primary-menu a[aria-current]').tap();
    await page.waitForURL(base+'products.html');
  }
  await cards.first().locator('.catalogue-card-image').click();
  await page.waitForURL(detailURL(pilot));
  await page.waitForTimeout(850);
  assert.equal(await page.locator('.studio-highlights dd').count(),4);
  assert.equal(await page.locator('.studio-set img').evaluate(el=>el.naturalWidth),width<600 ? 760 : 1254);
  await capture(page,'detail-'+width);
  console.log(width,'catalogue, filters, product studio, overflow OK');
}

async function verifyRecords(page) {
  await page.goto(base+'products.html');
  await page.locator('.catalogue-card').nth(products.length-1).waitFor({state:'attached'});
  const links = await page.locator('.catalogue-card').evaluateAll(cards=>cards.map(c=>
    [...c.querySelectorAll('a')].map(a=>a.href)));
  let photos=0, galleries=0, fields=0;
  for(const [index,product] of products.entries()) {
    assert.ok(links[index].every(link=>modelOf(link)===product.model));
    assert.equal(links[index][0],detailURL(product.model));
    await page.goto(links[index][0]);
    await page.locator('#detail-title').waitFor();
    await noOverflow(page);
    assert.equal(await page.locator('.detail-model strong').innerText(),product.model);
    assert.equal(await page.locator('#detail-title').textContent(),product.officialName || product.name);
    assert.equal(await page.locator('.spec-table tbody td').first().textContent(),product.model);
    assert.equal(modelOf(await page.locator('.detail-enquiry-button').getAttribute('href')),product.model);
    assert.equal(await page.locator('.studio-set').count(),Number(product.model===pilot));
    const copy=page.locator('.studio-sources .detail-description');
    if(await copy.count()) assert.equal(await copy.evaluate(el=>getComputedStyle(el).color),'rgb(204, 222, 241)');
    const table = await page.locator('.spec-table tbody tr').evaluateAll(rows=>rows.map(row=>[...row.cells].map(cell=>cell.textContent)));
    for (const [field,value] of Object.entries(product.specifications)) {
      if (product.specificationEvidence?.[field]?.status!=='verified' || typeof value!=='string') continue;
      assert.ok(table.some(([label,text])=>label===field && text===value),product.model+' '+field);
      fields++;
    }
    if(product.galleryPaths.length) {
      galleries++;
      for(const [i,path] of product.galleryPaths.entries()) {
        if (i) await page.locator('[data-gallery-next]').click();
        const src=await page.locator('[data-gallery-main]').evaluate(async im=>{await im.decode();return im.src;});
        assert.equal(src,base+path);
        if(product.model!==pilot){
          assert.ok(await page.locator('[data-gallery-main]').evaluate(el => parseFloat(el.style.width)>0 && parseFloat(el.style.height)>0));
        }
        photos++;
      }
    } else {
      assert.ok(await page.locator('.detail-art .photo-unavailable').isVisible());
    }
  }
  assert.ok(studioRequests.every(([url])=>modelOf(url)===pilot));
  console.log(products.length,'details,',fields,'verified string specifications,',galleries,'galleries,',photos,'photographs OK');
}

async function interactions(page,width) {
  const mobile = width<=430;
  if (mobile) {
    const touch=await page.context().newCDPSession(page);
    for(const [from,to,n] of [[280,100,2],[100,280,1]]) {
      for (const [type,x] of [['touchStart',from],['touchMove',to],['touchEnd',to]]) {
        await touch.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y:230}]});
      }
      await page.waitForTimeout(400);
      assert.equal(await page.locator('[data-mobile-photo-count]').innerText(),'Photo '+n+' of 6');
      assert.equal(await page.locator('dialog[open]').count(),0);
      if(n===2 && width===390) await capture(page,'swipe-390');
    }
    await touch.detach();
    if(width!==390) {
      console.log(width,'swipe both directions OK');
      return;
    }
  } else {
    await page.locator('[data-gallery-thumbnail]').nth(2).click();
    assert.ok((await page.locator('[data-gallery-main]').getAttribute('src')).endsWith('_03.png'));
    await page.locator('.product-gallery-stage').hover({position:{x:180,y:200}});
    await page.waitForTimeout(450);
    assert.notEqual(await page.locator('[data-gallery-open]').evaluate(el=>getComputedStyle(el).transform),'none');
  }
  await page.locator('[data-gallery-open]').click();
  await page.locator('[data-gallery-zoom]').click();
  assert.ok(await page.locator('.is-zoomed').evaluate(el=>el.scrollWidth>el.clientWidth));
  await capture(page,'zoom-'+width);
  await page.locator('[data-gallery-zoom]').click();
  await page.keyboard.press('ArrowRight');
  await page.locator('[data-gallery-close]').click();
  await page.locator('.studio-spec-link').click();
  await page.waitForTimeout(850);
  assert.ok(await page.locator('#specifications-title').evaluate(el=>el.getBoundingClientRect().top<innerHeight));
  await capture(page,'specs-'+width);
  for(const [index,model] of [[1,products[1].model],[0,pilot]]) {
    await page.locator('.detail-product-nav a').nth(index).click();
    await page.waitForURL(detailURL(model));
    assert.equal(await page.locator('.detail-model strong').textContent(),model);
    assert.equal(await page.locator('[data-product-gallery]').getAttribute('data-model'),model);
    if(index) { await page.waitForTimeout(570); await capture(page,'standard-'+width); }
  }
  await page.locator('.detail-enquiry-button').click();
  await page.waitForFunction(model=>document.querySelector('#contact-model')?.value===model,pilot);
  assert.equal(await page.locator('#contact-model').inputValue(),pilot);
  await page.locator('#contact-model').scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await capture(page,'enquiry-'+width);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(detailURL(pilot));
  assert.equal(await page.locator('[data-gallery-open]').evaluate(el=>el.getAnimations().length),0);
  assert.equal(await page.locator('.theme-toggle').count(),0);
  await page.waitForTimeout(330);
  await capture(page,'dark-'+width);
  console.log(width,'photo controls, zoom, specifications, switching, enquiry prefill, reduced motion OK');
}

async function checkPublicPages(width) {
  const page = await pageFor(width);
  for (const key of ['home','services','about','contact']) {
    await page.goto(base+(key==='home'?'index':key)+'.html',{waitUntil:'networkidle'});
    await page.locator('h1').first().waitFor();
    await page.waitForTimeout(900);
    await noOverflow(page);
    if (width===390 || width===1440) await capture(page,key+'-'+width);
  }
  console.log(width,'public pages render without overflow');
  await page.close();
}
try {
  await mkdir(out,{recursive:true});
  for(const width of [390,375,430,768,1366,1440,1920]) {
    const page=await pageFor(width);
    await verifyCatalogue(page,width);
    if(width<=430 || width===1440) await interactions(page,width);
    await page.close();
  }
  await verifyRecords(await pageFor(390));
  for (const widths of [[390,1440],[375,430,768],[1366,1920]]) {
    await Promise.all(widths.map(checkPublicPages));
  }
  assert.equal(errors.size,0);
} finally {
  console.log('Static server API responses:',[...missing],'Other errors:',[...errors]);
  await browser.close();
}
