import { categories } from '../data/categories.js';
import { displayGalleryPaths, unavailablePhotoMarkup } from '../components/product-image.js';
import { productEnquiryUrl } from '../components/product-content.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);

// Photography is used for exact catalogue models. The generic hero model is never substituted.
export function createProductShowroom(root, { compact = false } = {}) {
  let products = [], index = 0, photo = 0, revision = 0;
  let studio = null, studioPromise = null, infoTimer = 0, pendingInfo = null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  root.classList.add('showroom', compact ? 'showroom-compact' : 'showroom-full');
  root.innerHTML = `
    <div class="showroom-main" tabindex="0" role="region" aria-label="Product showroom. Use left and right arrow keys to switch products.">
      <div class="showroom-stage">
        <div class="stage-label"><span></span> Product studio</div>
        <span class="stage-gesture" aria-hidden="true"><span class="gesture-desktop">Drag to switch</span><span class="gesture-mobile">Swipe to switch</span></span>
        <div class="showroom-art" data-art></div>
        <button type="button" class="stage-inspect" data-inspect>Inspect photo <span aria-hidden="true">↗</span></button>
        <div class="photo-controls" hidden>
          <button type="button" data-photo-prev aria-label="Previous photo">←</button>
          <span data-photo-count></span>
          <button type="button" data-photo-next aria-label="Next photo">→</button>
        </div>
      </div>
      <div class="showroom-info" data-info></div>
    </div>
    <div class="showroom-browse">
      <div class="showroom-browse-head"><div><p class="showroom-overline">Browse selection</p><p data-position></p></div>
        <div class="showroom-step"><button type="button" data-prev aria-label="Previous product">←</button><button type="button" data-next aria-label="Next product">→</button></div>
      </div>
      <div class="showroom-rail" aria-label="Select a product"></div>
    </div>
    <p class="visually-hidden" role="status" aria-live="polite" data-announcement></p>
    <dialog class="showroom-dialog" aria-label="Product photo inspection">
      <div class="inspection-head"><strong data-inspection-title>Product photo</strong><button type="button" data-zoom aria-pressed="false">Zoom</button><button type="button" data-close aria-label="Close photo inspection">×</button></div>
      <div class="inspection-image" data-inspection-image></div>
      <div class="inspection-controls"><button type="button" data-dialog-prev>← Previous photo</button><span data-dialog-count></span><button type="button" data-dialog-next>Next photo →</button></div>
    </dialog>`;
  const find = selector => root.querySelector(selector);
  const main = find('.showroom-main'), art = find('[data-art]'), info = find('[data-info]');
  const rail = find('.showroom-rail'), dialog = find('dialog'), inspect = find('[data-inspect]');
  const paths = () => products[index] ? displayGalleryPaths(products[index]) : [];
  const animate = (element, frames, duration) => {
    if (!reduced.matches && element.animate) element.animate(frames, {duration, easing:'cubic-bezier(.2,.75,.2,1)', fill:'both'});
  };
  function prepareStudio(image, direction, transition, version) {
    if (navigator.connection?.saveData || reduced.matches || !window.WebGL2RenderingContext ||
        (navigator.deviceMemory && navigator.deviceMemory < 4)) return;
    // Load the renderer only when a real photograph is ready to display.
    studioPromise ||= import('./product-studio-scene.js')
      .then(({ createProductStudioScene }) => {
        if (!art.isConnected || !studioPromise) return null;
        return (studio = createProductStudioScene(art));
      })
      .catch(() => null);
    studioPromise.then(scene => {
      if (version !== revision || !scene) return;
      scene.show(image,direction,transition);
    });
  }
  function queueInfo() {
    if (!pendingInfo) return;
    const update = pendingInfo;
    pendingInfo = null;
    clearTimeout(infoTimer);
    if (reduced.matches || !update.transition) update.commit();
    else infoTimer = setTimeout(update.commit,studio ? 430 : 180);
  }
  function clearStudio() {
    studio?.dispose();
    studio = null;
    studioPromise = null;
  }
  function showInspection() {
    const list = paths();
    const image = find('[data-inspection-image]');
    image.innerHTML = list[photo] ? `<img src="${escape(list[photo])}" alt="${escape(products[index].model)} photo ${photo+1}">` : unavailablePhotoMarkup();
    find('[data-inspection-title]').textContent = products[index]?.model || 'Product photo';
    find('[data-dialog-count]').textContent = `${photo+1} / ${list.length}`;
    find('[data-dialog-prev]').disabled = find('[data-dialog-next]').disabled = list.length < 2;
    image.classList.remove('is-zoomed');
    find('[data-zoom]').setAttribute('aria-pressed','false');
  }
  function showPhoto(direction = 1, transition = true) {
    const list = paths();
    const current = list[photo];
    const version = ++revision;
    find('.photo-controls').hidden = list.length < 2;
    find('[data-photo-count]').textContent = `${photo+1} / ${list.length}`;
    inspect.hidden = !current;
    if (!current) { clearStudio(); art.innerHTML = unavailablePhotoMarkup(); queueInfo(); return; }
    const image = new Image();
    image.alt = `${products[index].model} product photo ${photo+1}`;
    image.className = 'studio-image';
    image.decoding = 'async';
    image.src = current;
    const ready = () => {
      if (version !== revision) return;
      for (const old of art.querySelectorAll('img')) {
        old.classList.add('studio-outgoing');
        if (transition && !reduced.matches && old.animate) {
          const out = old.animate([{opacity:1,transform:'translateX(0) scale(1)'},{opacity:0,transform:`translateX(${-direction*22}px) scale(.94)`}], {duration:280,easing:'ease-in',fill:'forwards'});
          out.finished.then(() => old.remove()).catch(() => old.remove());
        } else old.remove();
      }
      art.querySelector('.photo-unavailable')?.remove();
      art.append(image);
      if (transition) animate(image,[{opacity:0,transform:`translateX(${direction*28}px) scale(.95) rotateY(${direction*8}deg)`},{opacity:1,transform:'none'}],400);
      queueInfo();
      prepareStudio(image,direction,transition,version);
    };
    image.onload = ready;
    image.onerror = () => {
      if (version !== revision) return;
      clearStudio();
      art.innerHTML = unavailablePhotoMarkup();
      inspect.hidden = true;
      queueInfo();
    };
    if (image.complete && image.naturalWidth) { image.onload = null; ready(); }
  }
  function render(direction = 1, transition = true) {
    const product = products[index];
    if (!product) return;
    const category = categories.find(c => c.id === product.categoryId)?.name || 'Equipment';
    const model = encodeURIComponent(product.model);
    const markup = `<p class="showroom-overline">${escape(category)}${product.subcategory ? ` / ${escape(product.subcategory)}` : ''}</p>
      <h2>${escape(product.officialName || product.name || product.model)}</h2>
      <p class="showroom-model">Model <strong>${escape(product.model)}</strong></p>
      <p class="showroom-description">${escape(product.shortDescription || product.description || 'Contact us for product details and suitability.')}</p>
      <p class="showroom-price">${escape(product.priceLabel || 'Contact for price')}</p>
      <div class="showroom-actions"><a href="product-details.html?model=${model}">View details ↗</a><a href="${escape(productEnquiryUrl(product))}">Enquire</a></div>`;
    clearTimeout(infoTimer);
    if (transition) {
      info.inert = true;
      info.setAttribute('aria-busy','true');
    }
    const commitInfo = () => {
      info.innerHTML = markup;
      info.inert = false;
      info.removeAttribute('aria-busy');
      if (transition) animate(info,[{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],300);
    };
    pendingInfo = {commit:commitInfo,transition};
    find('[data-position]').textContent = `${index+1} of ${products.length} products`;
    find('[data-announcement]').textContent = `${product.model}, product ${index+1} of ${products.length}`;
    for (const button of rail.querySelectorAll('button')) {
      const selected = Number(button.dataset.index) === index;
      button.setAttribute('aria-pressed',String(selected));
      if (selected && transition) {
        const item = button.getBoundingClientRect(), bounds = rail.getBoundingClientRect();
        if (item.left < bounds.left || item.right > bounds.right) {
          rail.scrollBy({left:item.left-bounds.left,behavior:reduced.matches ? 'instant' : 'smooth'});
        }
      }
    }
    find('[data-prev]').disabled = find('[data-next]').disabled = products.length < 2;
    photo = 0;
    showPhoto(direction,transition);
  }
  function select(next) {
    if (!products.length) return;
    const normalized = (next + products.length) % products.length;
    if (normalized === index) return;
    const direction = next < index ? -1 : 1;
    index = normalized;
    render(direction);
    // Warm the next photograph without retaining another GPU texture.
    const following = products[(index + direction + products.length) % products.length];
    const nextPath = following && displayGalleryPaths(following)[0];
    if (nextPath) { const preload = new Image(); preload.decoding='async'; preload.src=nextPath; }
  }
  function changePhoto(step) {
    const list = paths();
    if (list.length < 2) return;
    photo = (photo + step + list.length) % list.length;
    showPhoto(step);
    if (dialog.open) showInspection();
  }
  find('[data-prev]').addEventListener('click', () => select(index-1));
  find('[data-next]').addEventListener('click', () => select(index+1));
  find('[data-photo-prev]').addEventListener('click', () => changePhoto(-1));
  find('[data-photo-next]').addEventListener('click', () => changePhoto(1));
  find('[data-dialog-prev]').addEventListener('click', () => changePhoto(-1));
  find('[data-dialog-next]').addEventListener('click', () => changePhoto(1));
  inspect.addEventListener('click', () => { showInspection(); dialog.showModal(); });
  find('[data-close]').addEventListener('click', () => dialog.close());
  find('[data-zoom]').addEventListener('click', () => {
    const zoomed = find('[data-inspection-image]').classList.toggle('is-zoomed');
    find('[data-zoom]').setAttribute('aria-pressed',String(zoomed));
  });
  dialog.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault(); changePhoto(event.key === 'ArrowRight' ? 1 : -1);
  });
  const inspectionArt = find('[data-inspection-image]');
  let inspectionDrag = null;
  inspectionArt.addEventListener('pointerdown', event => {
    if (event.button !== 0 || inspectionArt.classList.contains('is-zoomed')) return;
    inspectionDrag = {x:event.clientX,y:event.clientY,id:event.pointerId};
    inspectionArt.setPointerCapture(event.pointerId);
  });
  inspectionArt.addEventListener('pointerup', event => {
    if (!inspectionDrag || inspectionDrag.id !== event.pointerId) return;
    const dx=event.clientX-inspectionDrag.x, dy=event.clientY-inspectionDrag.y;
    inspectionDrag=null;
    if (Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)*1.4) changePhoto(dx<0 ? 1 : -1);
  });
  inspectionArt.addEventListener('pointercancel', () => { inspectionDrag=null; });
  dialog.addEventListener('close', () => inspect.focus());
  main.addEventListener('keydown', event => {
    if (event.target !== main || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault(); select(index + (event.key === 'ArrowRight' ? 1 : -1));
  });
  rail.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    select(index + (event.key === 'ArrowRight' ? 1 : -1));
    rail.querySelector(`[data-index="${index}"]`)?.focus({preventScroll:true});
  });
  let touch = null;
  art.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    touch = [event.clientX,event.clientY,event.pointerId];
    art.setPointerCapture(event.pointerId);
  });
  art.addEventListener('pointermove', event => {
    if (touch && event.pointerId === touch[2]) studio?.setDrag((event.clientX-touch[0])*.0025);
    else if (event.pointerType === 'mouse') {
      const bounds=art.getBoundingClientRect();
      studio?.setLight((event.clientX-bounds.left)/bounds.width*2-1);
    }
  });
  art.addEventListener('pointerleave', () => studio?.setLight(0));
  art.addEventListener('pointerup', event => {
    if (!touch || event.pointerId !== touch[2]) return;
    const dx = event.clientX-touch[0], dy = event.clientY-touch[1];
    touch = null;
    studio?.setDrag(0);
    if (Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)*1.4) select(index + (dx<0 ? 1 : -1));
  });
  art.addEventListener('pointercancel', () => { touch = null; studio?.setDrag(0); });
  window.addEventListener('pagehide', event => {
    if (!event.persisted) {
      revision++;
      clearTimeout(infoTimer);
      clearStudio();
    }
  });
  return {
    setProducts(items) {
      const previous = products[index]?.model;
      products = items;
      index = Math.max(0,products.findIndex(p => p.model === previous));
      root.hidden = !products.length;
      rail.innerHTML = products.map((p,i) => {
        const thumbnail = displayGalleryPaths(p)[0];
        return `<button type="button" data-index="${i}" aria-pressed="false">${thumbnail ? `<img class="rail-thumbnail" src="${escape(thumbnail)}" alt="" loading="lazy" decoding="async">` : `<span class="rail-number">${String(i+1).padStart(2,'0')}</span>`}<span><strong>${escape(p.model)}</strong><small>${escape(categories.find(c => c.id === p.categoryId)?.name || 'Equipment')}</small></span></button>`;
      }).join('');
      rail.querySelectorAll('img').forEach(image => image.addEventListener('error', () => image.remove(),{once:true}));
      rail.querySelectorAll('button').forEach(button => button.addEventListener('click', () => select(Number(button.dataset.index))));
      if (products.length) render(1,false);
    }
  };
}
