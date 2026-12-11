// Read-only against the standard local frontend/API. Supply a local browser installation.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

import { pathToFileURL } from 'node:url';

export async function checkLocalPublicPages() {
  const {chromium}=createRequire(import.meta.url)(process.env.VT_PLAYWRIGHT_MODULE);
  const origin='http://127.0.0.1:5500', api='http://127.0.0.1:4175';
  const response=await fetch(api+'/api/public/products');
  assert.equal(response.status,200);
  const {products}=await response.json();
  assert.equal(products.length,19);
  const browser=await chromium.launch({headless:true,executablePath:process.env.VT_BROWSER_EXECUTABLE});
  let passed=0;
  try {
    for(const width of [1280,390]){
      const context=await browser.newContext({viewport:{width,height:820}});
      await context.route('**/*',r=>[origin,api].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
      const page=await context.newPage();
      const errors=[];page.on('pageerror',e=>errors.push(e.name));
      for(const path of ['index','products','services','about','contact']){
        const loaded=await page.goto(origin+'/'+path+'.html');
        assert.equal(loaded.status(),200);await page.locator('h1').first().waitFor();
        if(path==='products') {
          await page.waitForFunction(()=>document.querySelector('#total-products')?.textContent==='19');
          assert.ok(await page.locator('#product-grid a[href*="product-details"]').count());
        }
        if(path==='contact') await page.getByRole('button',{name:'Email me a code'}).waitFor();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path+' layout');
        console.log('PASS',width,path);passed++;
      }
      for(const model of (width===1280?products:products.slice(0,1)).map(p=>p.model)){
        await page.goto(origin+'/product-details.html?model='+encodeURIComponent(model));
        const enquiry=page.locator('#product-detail a[href*="contact.html"]').first();
        await enquiry.waitFor();assert.equal(new URL(await enquiry.getAttribute('href'),origin).searchParams.get('model'),model);
        assert.ok(await page.locator('#product-detail').innerText().then(v=>v.includes(model)));
        await page.waitForFunction(()=>[...document.querySelectorAll('#product-detail img[src]')].filter(i=>i.loading!=='lazy').every(i=>i.complete && i.naturalWidth>0), null, {timeout:10000});
        console.log('PASS',width,model);passed++;
      }
      assert.deepEqual(errors,[]);await context.close();
    }
  } finally {await browser.close();}
  console.log('Public browser checks passed:',passed);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const ref = 'fszrsispjxunckknphaw';
  assert.equal(process.env.SUPABASE_URL?.replace(/\/$/, ''), 'https://' + ref + '.supabase.co');
  assert.equal((await readFile(new URL('../../supabase/.temp/project-ref', import.meta.url), 'utf8')).trim(), ref);
  await checkLocalPublicPages();
}
