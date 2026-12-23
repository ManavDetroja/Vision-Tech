import { categories } from '../data/categories.js';
import { createProductShowroom } from './product-showroom.js';

const spaces = [
  ['Homes','Entry points, shared areas and outdoor approaches can be planned around the way your household uses the property.'],
  ['Offices','Discuss coverage for entrances, reception areas and shared workplace spaces.'],
  ['Shops','Plan camera placement around entrances, sales floors and stock areas.'],
  ['Commercial sites','Bring cameras, recording systems and ongoing service together for your site requirements.']
];
const settingImages = [
  ['space-home.jpg','Residential exterior','vcmxnajg1','https://commons.wikimedia.org/wiki/File:Elegant-home-dusk_(Creative_Commons)_-_53790546182.jpg','https://creativecommons.org/licenses/by/2.0/','CC BY 2.0'],
  ['space-office.jpg','Office lobby','Canmenwalker','https://commons.wikimedia.org/wiki/File:CIBC_Square_Office_Lobby_view_2022.jpg','https://creativecommons.org/licenses/by/4.0/','CC BY 4.0'],
  ['space-shop.jpg','Shopping centre','Deshna Subramanian','https://commons.wikimedia.org/wiki/File:Interior_of_Modern_shopping_Mall.jpg','https://creativecommons.org/licenses/by/4.0/','CC BY 4.0'],
  ['security-entrance-1080.webp','Commercial entrance','','','','']
];
const services = [
  ['01','Sales & supply','Explore CCTV cameras, DVR and NVR systems, and supporting equipment.','products.html'],
  ['02','Installation & upgrades','Discuss installation and system upgrades for your site.','services.html#cctv-installation'],
  ['03','Service & technical support','Arrange maintenance, repair and troubleshooting for your CCTV system.','services.html#cctv-maintenance']
];

export function renderHomePage(target) {
  if (!target) return;
  target.innerHTML = `
    <div class="home-story">
      <section class="space-story story-section" id="solutions" aria-labelledby="spaces-title">
        <div class="story-wrap">
          <div class="space-heading" data-reveal><div><p class="story-label">01 / Security solutions</p>
            <h2 class="story-heading" id="spaces-title">Every space has a different view.</h2></div>
            <p>Start with the spaces you want to cover. We can help plan equipment, installation and ongoing support.</p>
          </div>
          <div class="space-spread" data-reveal>
            <figure class="space-image"><img src="assets/images/hero/space-home.jpg" alt="Residential exterior" loading="lazy" decoding="async"><figcaption></figcaption></figure>
            <div class="space-selector"><p class="story-label">Explore by setting</p>
              <div class="space-tabs" role="group" aria-label="Choose a setting">${spaces.map(([name],i) => `<button type="button" data-space="${i}" aria-pressed="${i===0}">${name}<span aria-hidden="true">↗</span></button>`).join('')}</div>
              <p class="space-description" aria-live="polite"></p>
              <a class="story-link" href="contact.html">Discuss your requirements →</a>
            </div>
          </div>
        </div>
      </section>
      <section class="story-section equipment-story" aria-labelledby="equipment-title">
        <div class="story-wrap">
          <div class="equipment-header" data-reveal><div><p class="story-label">02 / Equipment studio</p><h2 class="story-heading" id="equipment-title">Explore the equipment.</h2></div>
            <a href="products.html">Browse all products →</a></div>
          <div id="home-equipment"><p>Loading published equipment…</p></div>
        </div>
      </section>
      <section class="story-section service-story story-wrap" aria-labelledby="services-title">
        <div class="story-intro" data-reveal><p class="story-label">03 / Our services</p>
          <h2 class="story-heading" id="services-title">From supply to ongoing service.</h2>
          <p>Multi-brand CCTV and surveillance solutions, with support across the life of your system.</p>
          <a class="story-link" href="services.html">Explore our services →</a></div>
        <div class="solution-list" data-reveal>${services.map(([num,name,description,href]) => `
          <article class="solution-row"><span class="row-number">${num}</span><div><h3>${name}</h3><p>${description}</p></div><a href="${href}" aria-label="Explore ${name}">↗</a></article>`).join('')}</div>
      </section>
      <section class="story-section category-story story-wrap" aria-labelledby="category-title">
        <div data-reveal><p class="story-label">04 / Equipment categories</p><h2 class="story-heading" id="category-title">Browse by category.</h2></div>
        <nav class="category-lines" aria-label="Product categories" data-reveal>${categories.map(c => `<a href="products.html?category=${c.id}">${c.name} <span aria-hidden="true">↗</span></a>`).join('')}</nav>
      </section>
      <section class="story-section contact-story" aria-labelledby="contact-story-title"><div class="story-wrap" data-reveal>
        <div><p class="story-label">05 / VisionTech Solutions™</p><h2 class="story-heading" id="contact-story-title">Plan your system.</h2>
          <p>Talk to us about equipment, installation or ongoing support.</p><a class="story-link" href="about.html">About VisionTech Solutions™ →</a></div>
        <a href="contact.html">Make an enquiry →</a>
      </div></section>
    </div>`;
  const description = target.querySelector('.space-description');
  const figure = target.querySelector('.space-image');
  const caption = figure.querySelector('figcaption');
  let imageRevision = 0;
  function selectSpace(i) {
    description.textContent = spaces[i][1];
    target.querySelectorAll('[data-space]').forEach(button => button.setAttribute('aria-pressed',String(Number(button.dataset.space)===i)));
    const [file,label,author,source,license,licenseLabel] = settingImages[i];
    const version = ++imageRevision;
    const credit = () => {
      caption.innerHTML = author ? `${label} · <a href="${source}">${author}</a> · <a href="${license}">${licenseLabel}</a>` : label;
    };
    const current = figure.querySelector('img');
    const src = `assets/images/hero/${file}`;
    if (current.getAttribute('src') === src) { credit(); return; }
    const image = new Image();
    image.alt = label;
    image.onload = () => {
      if (version !== imageRevision) return;
      current.replaceWith(image);
      credit();
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches && image.animate) image.animate([{opacity:.35,transform:'scale(1.025)'},{opacity:1,transform:'scale(1)'}],{duration:420,easing:'ease-out'});
    };
    image.src = src;
  }
  target.querySelectorAll('[data-space]').forEach(button => button.addEventListener('click',() => selectSpace(Number(button.dataset.space))));
  selectSpace(0);
  const equipment = target.querySelector('#home-equipment');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      loadEquipment(equipment);
    }, {rootMargin:'500px'});
    observer.observe(equipment);
  } else loadEquipment(equipment);
}

async function loadEquipment(target) {
  try {
    const { products, catalogueUnavailable } = await import('../data/products.js');
    if (catalogueUnavailable || !products.length) throw Error('Catalogue unavailable');
    const featured = products.filter(p => p.featured === true);
    const seen = new Set(), diverse = [];
    for (const product of products) {
      if (!seen.has(product.categoryId)) { seen.add(product.categoryId); diverse.push(product); }
    }
    const selection = (featured.length ? featured : [...diverse,...products.filter(p => !diverse.includes(p))]).slice(0,4);
    createProductShowroom(target,{compact:true}).setProducts(selection);
  } catch {
    target.innerHTML = '<p>Equipment highlights are temporarily unavailable. <a href="products.html">Browse the catalogue →</a></p>';
  }
}
