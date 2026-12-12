/* ==========================================================
   3D mockup viewer (desktop only). Built into public/viewer3d.js:
     cd tools/3d && npm install && npm run build

   How it looks real without hand-made textures: the same garment
   photos the flat preview uses are projected straight onto the
   front and back of the 3D model, tinted the garment color, and
   the customer's design is projected on top. The sides, where no
   photo reaches, get plain fabric in the same color.
   ========================================================== */
import {
  WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, AmbientLight,
  Mesh, Group, MeshStandardMaterial, CanvasTexture, Texture, Box3, Vector3, Vector2,
  SphereGeometry, BufferGeometry, Float32BufferAttribute, TubeGeometry, CatmullRomCurve3,
  BoxGeometry, DoubleSide, SRGBColorSpace, LinearFilter, LinearMipmapLinearFilter, Color, MathUtils
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/* ---------- the models ---------- */
// depth: how puffy the model is front-to-back, relative to its height.
const MODELS = {
  tshirt: { glb: "/models/tshirt.glb", depth: 0.2 },
  hoodie: { glb: "/models/hoodie.glb" },
  hat: { build: buildHat, elev: 0.28 },
  tote: { build: buildTote },
  towel: { build: buildTowel }
};
export const shapes = Object.keys(MODELS);

function buildHat() {
  const g = new Group();
  // structured crown: taller at the front, rounding off to the back
  const crown = new SphereGeometry(1, 72, 36, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = crown.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const front = Math.max(0, z);                 // 0 at the back .. 1 at the front
    p.setY(i, y * (1.02 + 0.26 * front));
    p.setZ(i, z * 1.08);
  }
  crown.computeVertexNormals();
  g.add(new Mesh(crown));
  const btn = new SphereGeometry(0.07, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  btn.translate(0, 1.0, 0);
  g.add(new Mesh(btn));
  // pre-curved brim: out from the front of the crown, sloping down, sides bent lower
  const pos = [], idx = [], U = 48, V = 12;
  for (let i = 0; i <= U; i++) {
    // only the front half of the crown gets a brim, tapering to nothing at the sides
    const u = i / U * 2 - 1, a = u * Math.PI * 0.36;
    const ix = Math.sin(a), iz = Math.cos(a) * 1.08;
    const dx = Math.sin(a) * 0.3, dz = 1, dl = Math.hypot(dx, dz);
    const len = 0.04 + 0.92 * Math.sqrt(Math.max(0, 1 - u * u));
    for (let j = 0; j <= V; j++) {
      const v = j / V, L = len * v;
      pos.push(ix + dx / dl * L, -0.01 - L * 0.22 - 0.3 * Math.pow(Math.abs(u), 1.6) * v, iz + dz / dl * L);
    }
  }
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) {
    const a = i * (V + 1) + j, b = a + V + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const brim = new BufferGeometry();
  brim.setAttribute("position", new Float32BufferAttribute(pos, 3));
  brim.setIndex(idx);
  brim.computeVertexNormals();
  g.add(new Mesh(brim));
  return g;
}

function buildTote() {
  const g = new Group();
  const body = new BoxGeometry(1, 1, 0.1, 32, 32, 2);
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) { // pillow it out like a filled canvas bag
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const puff = 0.07 * Math.cos(Math.PI * x) * Math.cos(Math.PI * y * 0.9);
    p.setZ(i, Math.sign(z) * (0.012 + Math.max(0, puff)));
  }
  body.computeVertexNormals();
  g.add(new Mesh(body));
  for (const side of [1, -1]) {
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16 * Math.PI;
      pts.push(new Vector3(-Math.cos(t) * 0.17, 0.48 + Math.sin(t) * 0.42, side * 0.03));
    }
    g.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 40, 0.018, 8, false)));
  }
  return g;
}

function buildTowel() {
  return new Mesh(new RoundedBoxGeometry(1, 1.13, 0.1, 4, 0.035));
}

/* ---------- the material: photo + color + design, projected ---------- */
function makeMaterial(u) {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0, side: DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vObjPos;\nvarying vec3 vObjN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvObjPos = position;\nvObjN = normal;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec3 vObjPos;
varying vec3 vObjN;
uniform sampler2D uPhotoF; uniform sampler2D uPhotoB;
uniform sampler2D uArtF; uniform sampler2D uArtB;
uniform float uHasB; uniform vec2 uMin; uniform vec2 uSize;
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }`)
      .replace("#include <map_fragment>", `
vec2 uvF = (vObjPos.xy - uMin) / uSize;
vec2 uvB = vec2(1.0 - uvF.x, uvF.y);
float nz = normalize(vObjN).z;
float wF = smoothstep(0.02, 0.5, nz);
float wB = smoothstep(0.02, 0.5, -nz);
bool inside = uvF.x > 0.0 && uvF.x < 1.0 && uvF.y > 0.0 && uvF.y < 1.0;
vec4 pF = inside ? texture2D(uPhotoF, uvF) : vec4(0.0);
vec4 pB = inside ? texture2D(uPhotoB, uvB) : vec4(0.0);
// the photo's folds and shading, as a brightness multiplier around 1
float sF = clamp(lum(pF.rgb) / 0.86, 0.35, 1.12);
float sB = clamp(lum(pB.rgb) / 0.86, 0.35, 1.12);
float aF = wF * pF.a, aB = wB * pB.a * uHasB;
float shade = mix(1.0, sF, aF) * mix(1.0, sB, aB);
diffuseColor.rgb *= shade;
vec4 dF = inside ? texture2D(uArtF, uvF) : vec4(0.0);
vec4 dB = inside ? texture2D(uArtB, uvB) : vec4(0.0);
diffuseColor.rgb = mix(diffuseColor.rgb, dF.rgb * mix(1.0, sF, 0.8), dF.a * wF);
diffuseColor.rgb = mix(diffuseColor.rgb, dB.rgb * mix(1.0, sB, 0.8), dB.a * wB);
`);
  };
  return m;
}

const blank = (() => { const c = document.createElement("canvas"); c.width = c.height = 2; return c; })();
let aniso = 1;
function tex(src) {
  const t = src instanceof HTMLCanvasElement ? new CanvasTexture(src) : new Texture(src);
  t.colorSpace = SRGBColorSpace;
  // smooth at any angle or distance
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}
function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

/* ---------- open a viewer ----------
   opts: { shape, color, photoFront, photoBack, artFront, artBack, onSlow } */
export async function open(container, opts) {
  const def = MODELS[opts.shape];
  if (!def) throw new Error("No 3D model for " + opts.shape);

  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = SRGBColorSpace;
  aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  container.appendChild(renderer.domElement);
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.05, 50);

  scene.add(new HemisphereLight(0xffffff, 0x9a917f, 1.5));
  scene.add(new AmbientLight(0xffffff, 0.35));
  const key = new DirectionalLight(0xffffff, 1.5); key.position.set(1.5, 2.5, 3); scene.add(key);
  const rim = new DirectionalLight(0xffffff, 0.8); rim.position.set(-2, 1.5, -3); scene.add(rim);

  const [imgF, imgB] = await Promise.all([loadImage(opts.photoFront), opts.photoBack ? loadImage(opts.photoBack) : null]);
  const u = {
    uPhotoF: { value: tex(imgF) }, uPhotoB: { value: imgB ? tex(imgB) : tex(blank) }, uHasB: { value: imgB ? 1 : 0 },
    uArtF: { value: tex(opts.artFront || blank) }, uArtB: { value: tex(opts.artBack || blank) },
    uMin: { value: new Vector2() }, uSize: { value: new Vector2(1, 1) }
  };
  const mat = makeMaterial(u);
  mat.color = new Color(opts.color || "#ffffff");

  let obj;
  if (def.glb) obj = (await new GLTFLoader().loadAsync(def.glb)).scene;
  else obj = def.build();
  obj.traverse((o) => { if (o.isMesh) o.material = mat; });

  // Fit the model to the photo: height 1, width matching the photo's
  // proportions, centered — so the projected photo lands where it should.
  const pivot = new Group(); pivot.add(obj); scene.add(pivot);
  let box = new Box3().setFromObject(obj), sz = box.getSize(new Vector3());
  const aspect = imgF.naturalWidth / imgF.naturalHeight;
  const sx = def.glb ? (aspect / (sz.x / sz.y)) / sz.y : 1 / sz.y;
  obj.scale.set(sx, 1 / sz.y, def.depth ? (def.depth / (sz.z / sz.y)) / sz.y : 1 / sz.y);
  box = new Box3().setFromObject(obj); const c = box.getCenter(new Vector3());
  obj.position.sub(c);
  obj.updateMatrixWorld(true);
  // projection box in the model's own coordinates
  const inv = obj.matrixWorld.clone().invert();
  const fb = new Box3().setFromObject(obj);
  const lo = new Vector3(fb.min.x, fb.min.y, 0).applyMatrix4(inv), hi = new Vector3(fb.max.x, fb.max.y, 0).applyMatrix4(inv);
  u.uMin.value.set(Math.min(lo.x, hi.x), Math.min(lo.y, hi.y));
  u.uSize.value.set(Math.abs(hi.x - lo.x), Math.abs(hi.y - lo.y));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true; controls.dampingFactor = 0.09;
  controls.minPolarAngle = Math.PI * 0.3; controls.maxPolarAngle = Math.PI * 0.68;
  // how far back the camera sits so the whole item fits at any angle
  const fitSize = new Box3().setFromObject(obj).getSize(new Vector3());
  const halfW = Math.hypot(fitSize.x, fitSize.z) / 2, halfH = fitSize.y / 2, halfD = Math.max(fitSize.x, fitSize.z) / 2;
  function fitDistance() {
    const t = Math.tan(MathUtils.degToRad(camera.fov / 2));
    return Math.max(halfH * 1.3 / t, halfW * 1.12 / (t * camera.aspect)) + halfD;
  }
  let fitted = false;
  camera.position.set(0, 0.06, 3);
  controls.target.set(0, 0, 0);
  controls.update();

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const d = fitDistance();
    controls.minDistance = d * 0.5; controls.maxDistance = d * 1.4;
    if (!fitted) { camera.position.set(0, (def.elev || 0.06) * d, d); fitted = true; }
    controls.update();
    request();
  }

  // draw only when something moves (keeps laptops cool and quiet)
  let pending = false, spin = null, closed = false;
  const times = [];
  function frame(t) {
    pending = false;
    if (closed) return;
    let moving = false;
    if (spin) {
      const k = Math.min(1, (t - spin.t0) / spin.ms), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const az = spin.from + (spin.to - spin.from) * e;
      const r = camera.position.clone().sub(controls.target);
      const flat = Math.hypot(r.x, r.z);
      camera.position.set(Math.sin(az) * flat, r.y, Math.cos(az) * flat).add(controls.target);
      camera.lookAt(controls.target);
      if (k >= 1) { const done = spin.done; spin = null; if (done) done(); } else moving = true;
    }
    if (controls.update()) moving = true;
    const t0 = performance.now();
    renderer.render(scene, camera);
    if (times.length < 200) times.push([t, performance.now() - t0]);
    if (moving) request();
  }
  function request() { if (!pending && !closed) { pending = true; requestAnimationFrame(frame); } }
  controls.addEventListener("change", request);
  const ro = new ResizeObserver(resize); ro.observe(container);
  resize();

  function turnTo(az, ms, done) {
    const r = camera.position.clone().sub(controls.target);
    let from = Math.atan2(r.x, r.z);
    let to = az; while (to - from > Math.PI) to -= Math.PI * 2; while (from - to > Math.PI) to += Math.PI * 2;
    spin = { from, to, ms: ms || 700, t0: performance.now(), done };
    request();
  }

  // a welcome spin all the way around, which doubles as a speed test
  let wasHidden = document.hidden;
  const onVis = () => { if (document.hidden) wasHidden = true; };
  document.addEventListener("visibilitychange", onVis);
  spin = { from: 0, to: Math.PI * 2, ms: 2400, t0: performance.now(), done: () => {
    // median time between frames; ignored if the tab was hidden (browsers slow hidden tabs on purpose)
    const gaps = []; for (let i = 1; i < times.length; i++) gaps.push(times[i][0] - times[i - 1][0]);
    gaps.sort((a, b) => a - b);
    const med = gaps.length ? gaps[gaps.length >> 1] : 0;
    api.frameMs = med;
    if (!wasHidden && gaps.length > 10 && med > 45 && opts.onSlow) opts.onSlow(med);
  } };
  request();

  const api = {
    frameMs: 0,
    get info() { return { dist: camera.position.length(), fov: camera.fov, aspect: camera.aspect, fit: fitDistance(), size: fitSize.toArray(), w: container.clientWidth, h: container.clientHeight }; },
    setColor(hex) { mat.color.set(hex); request(); },
    setArt(front, back) {
      u.uArtF.value.dispose(); u.uArtB.value.dispose();
      u.uArtF.value = tex(front || blank); u.uArtB.value = tex(back || blank);
      request();
    },
    view(side) { turnTo(side === "back" ? Math.PI : 0); },
    reset() { const d = fitDistance(); camera.position.set(0, (def.elev || 0.06) * d, d); controls.update(); request(); },
    close() {
      closed = true; ro.disconnect(); controls.dispose(); document.removeEventListener("visibilitychange", onVis);
      scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      mat.dispose(); Object.values(u).forEach((x) => x.value && x.value.dispose && x.value.dispose());
      renderer.dispose(); renderer.domElement.remove();
    }
  };
  return api;
}
