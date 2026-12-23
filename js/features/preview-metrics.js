// Local opt-in measurements. Nothing is sent or stored outside this page.
export function showPreviewMetrics() {
  const panel = document.createElement('details');
  panel.className = 'preview-metrics';
  panel.innerHTML = '<summary>Local performance</summary><output></output><button type="button">Refresh measurements</button>';
  document.body.append(panel);
  const output = panel.querySelector('output');
  function update() {
    const nav = performance.getEntriesByType('navigation')[0];
    const paint = performance.getEntriesByName('first-contentful-paint')[0];
    const frame = performance.getEntriesByName('vision-hero-first-frame')[0];
    const samples = performance.getEntriesByName('vision-scene-submit').map(e => e.duration).sort((a,b) => a-b);
    const resources = performance.getEntriesByType('resource');
    const size = resources.reduce((total,entry) => total+entry.decodedBodySize,0);
    const ms = value => Number.isFinite(value) && value > 0 ? `${Math.round(value)} ms` : 'Unavailable';
    const average = samples.length ? samples.reduce((a,b) => a+b,0)/samples.length : NaN;
    const p95 = samples[Math.max(0,Math.ceil(samples.length*.95)-1)];
    output.textContent = `DOM ready ${ms(nav?.domContentLoadedEventEnd)} · First content ${ms(paint?.startTime)} · Hero first frame ${ms(frame?.startTime)} · Resource bodies ${Math.round(size/1024)} KiB · Scene render submission ${samples.length} frames, mean ${average.toFixed(1)} ms, p95 ${Number.isFinite(p95) ? p95.toFixed(1) : '—'} ms. CPU-side timing only.`;
  }
  panel.querySelector('button').addEventListener('click',update);
  panel.addEventListener('toggle',() => { if (panel.open) update(); });
  window.addEventListener('load',update,{once:true});
  update();
}
