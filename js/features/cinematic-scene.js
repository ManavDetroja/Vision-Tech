import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from '../vendor/three/addons/environments/RoomEnvironment.js';

// The static frontend already ships JS and WebP. Keep the source glTF intact.
async function loadCamera() {
  const { default: packed } = await import('../data/camera-mesh.js');
  const bytes = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const json = await new Response(stream).text();
  return new GLTFLoader().parseAsync(json, new URL('../../assets/images/hero/',import.meta.url).href);
}

function disposeModel(root) {
  const resources = new Set();
  root.traverse(object => {
    if (!object.isMesh) return;
    resources.add(object.geometry);
    for (const material of [object.material].flat()) {
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
    }
  });
  resources.forEach(resource => resource.dispose());
}

export function initializeCinematicScene(hero) {
  if (!hero) return;
  const stage = hero.querySelector('[data-cinema-model]');
  const canvas = stage.querySelector('canvas');
  const controls = stage.querySelector('.cinema-model-controls');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mobileQuery = matchMedia('(max-width: 1000px)');
  const compact = hero.classList.contains('installation-view');
  const constrained = mobileQuery.matches || compact;
  let disposed = false;
  const measureScene = ['1','scene'].includes(new URLSearchParams(location.search).get('measure')) && ['localhost','127.0.0.1'].includes(location.hostname);
  let measuredFrames = 0;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
  } catch { return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1,constrained ? 1.2 : 1.55));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .95;
  renderer.shadowMap.enabled = !constrained;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(33,1,.1,40);
  camera.position.set(0,.8,5.3);
  camera.lookAt(0,-.18,0);
  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environmentTarget = pmrem.fromScene(environment,.04);
  scene.environment = environmentTarget.texture;
  scene.environmentIntensity = .78;
  environment.dispose();
  pmrem.dispose();
  function light(color,intensity,x,y,z) {
    const source = new THREE.DirectionalLight(color,intensity);
    source.position.set(x,y,z);
    scene.add(source);
    return source;
  }
  const key = light(0xe3efff,1.95,-3,5,4);
  key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);
  Object.assign(key.shadow.camera,{left:-4,right:4,top:4,bottom:-4,near:.5,far:20});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias=-.0005;
  const rimLight = light(0x66b8ff,4.7,4,2,-3);
  light(0xffd6a5,.9,-3,-1,-2);
  const rig = new THREE.Group();
  scene.add(rig);
  let loaded=false, visible=false, frame=0, last=0, drag=null, scroll=0, pointer=0;
  let yaw=-.55, targetYaw=-.55, pitch=.08, targetPitch=.08, entrance=0;
  function resize() {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if (!w || !h || disposed) return;
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.position.z=mobileQuery.matches ? 4.1 : 5.3;
    camera.lookAt(0,-.18,0);
    camera.updateProjectionMatrix();
    schedule();
  }
  function tick(now) {
    frame=0;
    if (!visible || document.hidden || !loaded) return;
    // Avoid submitting every refresh on high-frequency mobile displays.
    if (constrained && last && now-last < 15 && !reduced.matches) { schedule(); return; }
    const dt=last ? Math.min(50,now-last) : 16;
    last=now;
    entrance=Math.min(1,entrance+dt/1200);
    const sweep=Math.sin(Math.PI*entrance)**2;
    const blend=reduced.matches ? 1 : 1-Math.exp(-dt/95);
    const desiredYaw=targetYaw + (reduced.matches ? 0 : pointer*.24 + scroll*.56);
    const desiredPitch=targetPitch + (reduced.matches ? 0 : scroll*.19);
    yaw+=(desiredYaw-yaw)*blend;
    pitch+=(desiredPitch-pitch)*blend;
    rig.rotation.set(pitch + sweep*.09,yaw-sweep*.56,-.035);
    const mobile = mobileQuery.matches || compact;
    const turn = Math.min(1,Math.abs(yaw+.55));
    rig.position.set((mobile ? .12-.1*turn : .15)+sweep*.14,-.18-sweep*.055,0);
    rimLight.position.x=3.8+pointer*1.7;
    rimLight.intensity=4.7+sweep*1.9;
    rig.scale.setScalar(1+sweep*.035);
    camera.position.x = reduced.matches ? 0 : scroll * .32;
    const baseDistance = mobile ? 4.25 + .65*turn : 5.1;
    camera.position.z = Math.max(baseDistance - scroll*.4, 5.5/camera.aspect);
    camera.position.y = .77 + scroll*.37;
    camera.lookAt(0,-.18,0);
    const renderStart = measureScene && measuredFrames < 600 ? performance.now() : 0;
    renderer.render(scene,camera);
    if (!stage.classList.contains('is-ready')) {
      stage.classList.add('is-ready');
      hero.classList.add('scene-ready');
      controls.hidden=false;
    }
    if (renderStart) {
      if (!measuredFrames) performance.mark('vision-hero-first-frame');
      performance.measure('vision-scene-submit', {start:renderStart,end:performance.now()});
      measuredFrames++;
    }
    if (entrance<1 || Math.abs(desiredYaw-yaw)>.001 || Math.abs(desiredPitch-pitch)>.001) schedule();
  }
  function schedule() {
    if (!frame && visible && !document.hidden && loaded) frame=requestAnimationFrame(tick);
  }
  function updateScroll() {
    if (!visible || disposed) return;
    const bounds=hero.getBoundingClientRect();
    scroll=reduced.matches ? 0 : Math.max(0,Math.min(1,-bounds.top / Math.max(1,bounds.height)));
    hero.style.setProperty('--scene-scroll',scroll.toFixed(3));
    schedule();
  }
  function reset() { targetYaw=-.55; targetPitch=.08; pointer=0; schedule(); }
  canvas.addEventListener('pointerdown',event => {
    if (event.button!==0) return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,yaw:targetYaw,pitch:targetPitch};
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove',event => {
    if (drag && event.pointerId===drag.id) {
      targetYaw=drag.yaw+(event.clientX-drag.x)*.009;
      targetPitch=Math.max(-.45,Math.min(.45,drag.pitch+(event.clientY-drag.y)*.004));
    } else if (event.pointerType==='mouse' && !reduced.matches) {
      const bounds=canvas.getBoundingClientRect();
      pointer=(event.clientX-bounds.left)/bounds.width-.5;
    } else return;
    schedule();
  },{passive:true});
  function endDrag() { drag=null; canvas.classList.remove('dragging'); }
  for (const event of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(event,endDrag);
  canvas.addEventListener('pointerleave',() => { pointer=0; schedule(); });
  stage.querySelector('[data-model-rotate]').addEventListener('click',() => { targetYaw+=Math.PI/4; schedule(); });
  stage.querySelector('[data-model-reset]').addEventListener('click',reset);
  canvas.tabIndex=0;
  canvas.addEventListener('keydown',event => {
    if (event.key==='ArrowLeft' || event.key==='ArrowRight') {
      event.preventDefault();
      targetYaw += (event.key==='ArrowLeft' ? -1 : 1)*Math.PI/6;
      schedule();
    } else if(event.key==='Home') reset();
  });
  const sizing=new ResizeObserver(resize);
  sizing.observe(stage);
  const visibility=new IntersectionObserver(([entry]) => {
    visible=entry.isIntersecting;
    if (visible) { last=0; updateScroll(); }
    else {
      cancelAnimationFrame(frame);
      frame=0;
      stage.classList.remove('is-ready');
    }
  });
  visibility.observe(stage);
  window.addEventListener('scroll',updateScroll,{passive:true});
  function resume() { last=0; schedule(); }
  function motionChanged() { entrance=1; updateScroll(); }
  document.addEventListener('visibilitychange',resume);
  reduced.addEventListener('change',motionChanged);
  function release() {
    if (disposed) return;
    disposed=true;
    loaded=false;
    cancelAnimationFrame(frame);
    sizing.disconnect();
    visibility.disconnect();
    window.removeEventListener('scroll',updateScroll);
    document.removeEventListener('visibilitychange',resume);
    reduced.removeEventListener('change',motionChanged);
    disposeModel(rig);
    environmentTarget.dispose();
    key.shadow.dispose();
    renderer.dispose();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    stage.classList.remove('is-ready');
    hero.classList.remove('scene-ready');
    canvas.tabIndex=-1;
    controls.hidden=true;
  }
  window.addEventListener('pagehide',event => { if(!event.persisted) release(); });
  canvas.addEventListener('webglcontextlost',release,{once:true});
  loadCamera().then(gltf => {
    const model=gltf.scene;
    if(disposed) { disposeModel(model); return; }
    // Add a layered optical surface over the model's flat glass pane.
    const optics = new THREE.Group();
    optics.position.set(.0008,.18785,.200);
    const barrel = new THREE.MeshStandardMaterial({color:0x111923,metalness:.72,roughness:.26});
    const rim = new THREE.MeshStandardMaterial({color:0x445666,metalness:.85,roughness:.2});
    const glass = new THREE.MeshPhysicalMaterial({
      color:0x0d335c,metalness:.68,roughness:.07,clearcoat:1,clearcoatRoughness:.06,
      transparent:true,opacity:.35,depthWrite:false
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(.036,48),barrel);
    optics.add(disc);
    for (const [radius,tube,z] of [[.034,.0018,.0008],[.028,.001,.0015],[.021,.0008,.002]]) {
      const ring=new THREE.Mesh(new THREE.TorusGeometry(radius,tube,8,48),rim);
      ring.position.z=z;
      optics.add(ring);
    }
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(.013,40),new THREE.MeshBasicMaterial({color:0x01050a}));
    pupil.position.z=.0016;
    optics.add(pupil);
    for (const [radius,colour,angle,arc] of [[.016,0x5d9ad7,.2,2.1],[.019,0x43a3b5,3.6,2.25],[.009,0x95c4ff,1.8,.8]]) {
      const glint = new THREE.Mesh(new THREE.RingGeometry(radius-.001,radius,40,1,angle,arc),new THREE.MeshBasicMaterial({color:colour}));
      glint.position.z=.0019;
      optics.add(glint);
    }
    const lens=new THREE.Mesh(new THREE.SphereGeometry(.025,32,16),glass);
    lens.scale.z=.15;
    lens.position.z=.002;
    optics.add(lens);
    model.add(optics);
    model.traverse(object => {
      const material=object.material;
      if (material?.name==='security_camera_01') {
        material.color.setHex(0xdce8fa);
        material.roughness=.74;
      }
    });
    model.traverse(object => {
      if (object.isMesh) { object.castShadow=true; object.receiveShadow=true; }
    });
    const bounds=new THREE.Box3().setFromObject(model);
    const center=bounds.getCenter(new THREE.Vector3());
    const size=bounds.getSize(new THREE.Vector3());
    model.position.sub(center);
    const holder=new THREE.Group();
    holder.add(model);
    holder.scale.setScalar(3.15/Math.max(size.x,size.y,size.z));
    rig.add(holder);
    loaded=true;
    entrance=reduced.matches ? 1 : 0;
    resize();
    updateScroll();
  }).catch(release);
  resize();
}
