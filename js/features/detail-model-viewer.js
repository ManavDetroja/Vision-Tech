import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from '../vendor/three/addons/environments/RoomEnvironment.js';

export async function mountProductModel(host, asset) {
  if (!host || !asset?.url || !asset.source || !asset.license || !asset.attribution) return;
  const gallery = host.parentElement.querySelector('[data-product-gallery]');
  let renderer, environment, scene, model, returnButton, frame = 0, disposed = false;
  const cleanup = () => {
    disposed = true;
    if (frame) cancelAnimationFrame(frame);
    observer?.disconnect();
    model?.traverse(object => {
      object.geometry?.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.filter(Boolean).forEach(material => {
        Object.values(material).forEach(value => { if (value?.isTexture) value.dispose(); });
        material.dispose();
      });
    });
    environment?.dispose();
    renderer?.dispose();
    host.hidden = true;
    if (gallery) gallery.hidden = false;
    host.replaceChildren();
    returnButton?.remove();
  };
  let observer;
  try {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', 'Interactive 3D product. Drag or use arrow keys to rotate.');
    canvas.tabIndex = 0;
    renderer = new THREE.WebGLRenderer({canvas, alpha:true, antialias:devicePixelRatio < 2, powerPreference:'low-power'});
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.4));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, .01, 100);
    const room = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    environment = pmrem.fromScene(room, .04);
    scene.environment = environment.texture;
    room.dispose(); pmrem.dispose();
    const light = new THREE.DirectionalLight(0xe4efff, 2);
    light.position.set(3,5,4);
    scene.add(light);
    const gltf = await new GLTFLoader().loadAsync(asset.url);
    model = gltf.scene;
    const bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3()).length();
    if (!Number.isFinite(size) || size <= 0) throw new Error('Empty model');
    model.position.sub(center);
    const rig = new THREE.Group();
    rig.add(model); scene.add(rig);
    const baseDistance = size * 1.85;
    let distance = baseDistance, yaw = -.45, pitch = .12, drag = null;
    function render() {
      frame = 0;
      if (disposed) return;
      rig.rotation.set(pitch, yaw, 0);
      camera.position.set(0,0,distance);
      camera.lookAt(0,0,0);
      renderer.render(scene,camera);
    }
    function schedule() { if (!frame && !disposed) frame = requestAnimationFrame(render); }
    function resize() {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width,height,false);
      camera.aspect = width/height; camera.updateProjectionMatrix(); schedule();
    }
    const controls = document.createElement('div');
    controls.className = 'model-viewer-controls';
    controls.innerHTML = '<button type="button" data-in>Zoom in</button><button type="button" data-out>Zoom out</button><button type="button" data-photos>View photos</button>';
    const credit = document.createElement('p');
    credit.className = 'model-viewer-credit';
    credit.textContent = asset.attribution + ' · ' + asset.license;
    host.append(canvas, controls, credit);
    const zoom = factor => { distance = Math.max(baseDistance*.45,Math.min(baseDistance*2.5,distance*factor)); schedule(); };
    controls.querySelector('[data-in]').onclick = () => zoom(.85);
    controls.querySelector('[data-out]').onclick = () => zoom(1.18);
    returnButton = document.createElement('button');
    returnButton.type = 'button';
    returnButton.className = 'model-return';
    returnButton.textContent = 'Open 3D viewer';
    returnButton.hidden = true;
    host.after(returnButton);
    returnButton.onclick = () => {
      returnButton.hidden = true; host.hidden = false;
      if (gallery) gallery.hidden = true;
      resize();
    };
    controls.querySelector('[data-photos]').onclick = () => {
      host.hidden = true; returnButton.hidden = false;
      if (gallery) gallery.hidden = false;
    };
    canvas.onpointerdown = event => {
      drag = {x:event.clientX,y:event.clientY,id:event.pointerId};
      canvas.setPointerCapture(event.pointerId);
    };
    canvas.onpointermove = event => {
      if (!drag || drag.id !== event.pointerId) return;
      yaw += (event.clientX-drag.x)*.012;
      pitch = Math.max(-1.3,Math.min(1.3,pitch+(event.clientY-drag.y)*.012));
      drag.x=event.clientX; drag.y=event.clientY; schedule();
    };
    canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };
    canvas.onkeydown = event => {
      if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === 'ArrowLeft') yaw -= .15;
      if (event.key === 'ArrowRight') yaw += .15;
      if (event.key === 'ArrowUp') pitch = Math.max(-1.3,pitch-.15);
      if (event.key === 'ArrowDown') pitch = Math.min(1.3,pitch+.15);
      schedule();
    };
    canvas.addEventListener('webglcontextlost', cleanup, {once:true});
    host.hidden = false;
    if (gallery) gallery.hidden = true;
    observer = new ResizeObserver(resize);
    observer.observe(canvas); resize();
    addEventListener('pagehide', event => { if (!event.persisted) cleanup(); }, {once:true});
  } catch {
    cleanup();
  }
}
