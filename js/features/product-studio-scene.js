import * as THREE from '../vendor/three/three.module.js';

// The catalogue supplies photographs, not meshes. Each cutout is a textured
// plane in a real 3D scene. Never synthesize unseen sides of a product.
export function createProductStudioScene(container) {
  const canvas = document.createElement('canvas');
  canvas.className = 'studio-webgl';
  canvas.setAttribute('aria-hidden', 'true');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha:true, antialias:!matchMedia('(max-width: 760px)').matches, powerPreference:'low-power' });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, matchMedia('(max-width: 760px)').matches ? 1.25 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, .1, 30);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let current = null, outgoing = null, frame = 0, start = 0, direction = 1;
  let drag = 0, pointerLight = 0, visible = true, lost = false, disposed = false, intro = false;
  container.append(canvas);

  function makePanel(image) {
    // Trim transparent margins so the product, rather than its file canvas,
    // fills the stage. Opaque or unreadable images use the HTML fallback.
    const source = document.createElement('canvas');
    const ratio = Math.min(1, 1200 / Math.max(image.naturalWidth,image.naturalHeight));
    source.width = Math.max(1,Math.round(image.naturalWidth*ratio));
    source.height = Math.max(1,Math.round(image.naturalHeight*ratio));
    const context = source.getContext('2d',{willReadFrequently:true});
    if (!context) return null;
    try {
      context.drawImage(image,0,0,source.width,source.height);
      const {data} = context.getImageData(0,0,source.width,source.height);
      let left=source.width, top=source.height, right=-1, bottom=-1, transparent=false;
      for (let y=0; y<source.height; y++) for (let x=0; x<source.width; x++) {
        const alpha=data[(y*source.width+x)*4+3];
        if (alpha<245) transparent=true;
        if (alpha>24) {
          left=Math.min(left,x); right=Math.max(right,x);
          top=Math.min(top,y); bottom=Math.max(bottom,y);
        }
      }
      if (!transparent || right<left || bottom<top) return null;
      const pad=3;
      left=Math.max(0,left-pad); top=Math.max(0,top-pad);
      right=Math.min(source.width-1,right+pad); bottom=Math.min(source.height-1,bottom+pad);
      const cropped=document.createElement('canvas');
      cropped.width=right-left+1; cropped.height=bottom-top+1;
      cropped.getContext('2d').drawImage(source,left,top,cropped.width,cropped.height,0,0,cropped.width,cropped.height);
      const texture=new THREE.CanvasTexture(cropped);
      texture.colorSpace=THREE.SRGBColorSpace;
      const aspect=cropped.width/cropped.height;
      const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false});
      const light={value:0};
      material.onBeforeCompile=shader => {
        shader.uniforms.studioLight=light;
        shader.fragmentShader='uniform float studioLight;\n'+shader.fragmentShader.replace(
          '#include <map_fragment>',
          '#include <map_fragment>\n diffuseColor.rgb *= 1.0 + 0.065 * studioLight * (0.5 - vMapUv.x);'
        );
      };
      const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1),material);
      const group=new THREE.Group();
      group.add(mesh);
      const shadowMaterial=new THREE.ShaderMaterial({
        uniforms:{ map:{value:texture}, opacity:{value:.13}, texel:{value:new THREE.Vector2(1/cropped.width,1/cropped.height)} },
        vertexShader:'varying vec2 uv0; void main(){uv0=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader:`uniform sampler2D map; uniform float opacity; uniform vec2 texel; varying vec2 uv0;
          void main(){float a=0.0; for(int x=-2;x<=2;x++) for(int y=-2;y<=2;y++)
            a+=texture2D(map,uv0+vec2(float(x),float(y))*texel*5.0).a;
            gl_FragColor=vec4(0.015,0.035,0.065,a*opacity/25.0);}`,
        transparent:true, depthWrite:false, side:THREE.DoubleSide
      });
      const shadow=new THREE.Mesh(new THREE.PlaneGeometry(1,1),shadowMaterial);
      shadow.rotation.x=-Math.PI/2;
      group.add(shadow);
      scene.add(group);
      return {group,mesh,shadow,texture,material,shadowMaterial,light,aspect};
    } catch {
      return null; // For example, a cross-origin image without CORS.
    }
  }
  function disposePanel(panel) {
    if (!panel) return;
    scene.remove(panel.group);
    panel.mesh.geometry.dispose(); panel.shadow.geometry.dispose();
    panel.material.dispose(); panel.shadowMaterial.dispose(); panel.texture.dispose();
  }
  function fit(panel) {
    if (!panel) return;
    const viewHeight=2*Math.tan(THREE.MathUtils.degToRad(34/2))*5.4;
    const height=Math.min(viewHeight*.79,viewHeight*camera.aspect*.81/panel.aspect);
    const width=height*panel.aspect;
    panel.mesh.scale.set(width,height,1);
    panel.shadow.scale.set(width*1.12,height*.65,1);
    panel.shadow.position.y=-height*.49;
    panel.shadow.position.z=-.08;
  }
  function draw(now=performance.now()) {
    frame=0;
    if (disposed || lost || !visible || document.hidden) return;
    const t=start ? Math.min(1,(now-start)/950) : 1;
    const ease=t*t*(3-2*t);
    const arc=Math.sin(Math.PI*ease);
    const smooth=(a,b,x) => { const v=Math.max(0,Math.min(1,(x-a)/(b-a))); return v*v*(3-2*v); };
    camera.position.set(direction*arc*.55+pointerLight*.035,.48+arc*.20,5.4+arc*.65);
    camera.lookAt(0,0,0);
    if (current) {
      const travel=intro ? .5 : 1.65;
      current.group.position.set(direction*(1-ease)*travel,0,-(1-ease)*(intro ? .35 : 1.1));
      current.mesh.rotation.y=direction*(1-ease)*(intro ? -.3 : -.8)+drag;
      current.light.value=direction*(1-ease)+pointerLight*.65;
      current.shadow.position.x=0;
      current.shadowMaterial.uniforms.opacity.value=.13*smooth(.18,.85,t);
      current.material.opacity=intro ? .75+.25*ease : smooth(.18,.85,t);
    }
    if (outgoing) {
      outgoing.group.position.set(-direction*ease*1.65,0,-ease*1.1);
      outgoing.mesh.rotation.y=direction*ease*.8;
      outgoing.light.value=-direction*ease;
      outgoing.material.opacity=1-smooth(.15,.76,t);
      outgoing.shadowMaterial.uniforms.opacity.value=.13*(1-smooth(.15,.76,t));
    }
    renderer.render(scene,camera);
    container.classList.toggle('scene-rendering', Boolean(current));
    if (t<1) frame=requestAnimationFrame(draw);
    else if (outgoing) { disposePanel(outgoing); outgoing=null; }
  }
  function schedule() {
    if (!frame && !disposed && !lost && visible && !document.hidden) frame=requestAnimationFrame(draw);
  }
  function resize() {
    const w=container.clientWidth, h=container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w,h,false);
    camera.aspect=w/h; camera.updateProjectionMatrix();
    fit(current); fit(outgoing); schedule();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(container);
  const intersection=new IntersectionObserver(([entry]) => {
    visible=entry.isIntersecting;
    if (visible) schedule();
    else container.classList.remove('scene-rendering');
  });
  intersection.observe(container);
  document.addEventListener('visibilitychange',schedule);
  canvas.addEventListener('webglcontextlost',event => {
    event.preventDefault(); lost=true;
    container.classList.remove('scene-rendering');
  });
  function show(image, step=1, transition=true) {
    if (disposed || lost) return false;
    const next=makePanel(image);
    if (!next) {
      disposePanel(current); disposePanel(outgoing);
      current=outgoing=null;
      container.classList.remove('scene-rendering');
      return false;
    }
    const first = !current;
    disposePanel(outgoing);
    outgoing=transition && !reduced.matches ? current : null;
    if (!outgoing) disposePanel(current);
    current=next; direction=step<0 ? -1 : 1; drag=0;
    intro=first;
    start=(outgoing || (first && !reduced.matches)) ? performance.now() : 0;
    fit(current);
    resize(); schedule();
    return true;
  }
  return {
    show,
    setDrag(value) {
      if (reduced.matches) return;
      drag=Math.max(-.32,Math.min(.32,value));
      schedule();
    },
    setLight(value) {
      if (reduced.matches) return;
      pointerLight=Math.max(-1,Math.min(1,value));
      schedule();
    },
    dispose() {
      disposed=true;
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange',schedule);
      observer.disconnect(); intersection.disconnect();
      disposePanel(current); disposePanel(outgoing);
      renderer.dispose();
      if (!lost) renderer.forceContextLoss();
      canvas.remove();
      container.classList.remove('scene-rendering');
    }
  };
}
