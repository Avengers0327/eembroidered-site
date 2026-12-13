/* ==========================================================
   3D mockup viewer (desktop only). Built into public/viewer3d.js:
     cd tools/3d && npm install && npm run build

   How it looks real without hand-made textures: the same garment
   photos the flat preview uses are projected straight onto the
   front and back of the 3D model, tinted the garment color, and
   the customer's design is projected on top. The sides, where no
   photo reaches, get plain fabric in the same color.

   The shirt and hoodie models were made from flat-lay photos, so
   they're "inflated" here into the round shape of a body wearing
   them (an invisible mannequin).
   ========================================================== */
import {
  WebGLRenderer, Scene, PerspectiveCamera, DirectionalLight,
  Mesh, Group, MeshPhysicalMaterial, MeshBasicMaterial, CanvasTexture, Texture, Box3, Vector3, Vector2,
  SphereGeometry, BufferGeometry, Float32BufferAttribute, TubeGeometry, CatmullRomCurve3, PlaneGeometry,
  BoxGeometry, DoubleSide, SRGBColorSpace, LinearFilter, LinearMipmapLinearFilter, Color, MathUtils,
  AmbientLight, NeutralToneMapping
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/* ---------- the models ----------
   inflate: how round the body inside the garment is (front-to-back).
   photo:   false = don't paint the product photo onto it (the model's
            shape doesn't match the photo closely enough). */
const MODELS = {
  tshirt: { glb: "/models/tshirt.glb", inflate: 0.085, worn: true },
  hoodie: { glb: "/models/hoodie.glb", inflate: 0.1, worn: true },
  hat: { build: buildHat, elev: 0.3, photo: false, fit: 0.8 },
  tote: { build: buildTote },
  towel: { build: buildTowel }
};
export const shapes = Object.keys(MODELS);

/* ---------- inflate a flat-lay garment into a worn one ----------
   Every point is pushed out front (or back) by how far it is from
   the garment's outline: sleeves become tubes, the body becomes an
   oval torso, and the outline itself stays exactly where the photo
   has it, so the projected photo still lines up. */
function inflate(root, amount) {
  let mesh = null;
  root.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  if (!mesh) return;
  let g = mesh.geometry;
  g.deleteAttribute("normal"); if (g.attributes.uv) g.deleteAttribute("uv");
  g = mergeVertices(g, 1e-4);
  g.computeVertexNormals();      // which way each point faces tells front from back
  mesh.geometry = g;
  const nrm = g.attributes.normal;
  const p = g.attributes.position, idx = g.index.array;
  g.computeBoundingBox();
  const bb = g.boundingBox, Hraw = bb.max.y - bb.min.y, zc = (bb.max.z + bb.min.z) / 2;
  // 1. the outline, drawn into a grid
  const G = 256, cell = Math.max(bb.max.x - bb.min.x, Hraw) / (G - 10);
  const ox = bb.min.x - 5 * cell, oy = bb.min.y - 5 * cell;
  const nx = Math.ceil((bb.max.x - bb.min.x) / cell) + 10, ny = Math.ceil(Hraw / cell) + 10;
  const mask = new Uint8Array(nx * ny);
  for (let t = 0; t < idx.length; t += 3) {
    const ax = (p.getX(idx[t]) - ox) / cell, ay = (p.getY(idx[t]) - oy) / cell;
    const bx = (p.getX(idx[t + 1]) - ox) / cell, by = (p.getY(idx[t + 1]) - oy) / cell;
    const cx = (p.getX(idx[t + 2]) - ox) / cell, cy = (p.getY(idx[t + 2]) - oy) / cell;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-6) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(nx - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(ny - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
      const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
      if (w0 >= -0.02 && w1 >= -0.02 && 1 - w0 - w1 >= -0.02) mask[y * nx + x] = 1;
    }
  }
  // 2. distance from the outline (two-pass chamfer)
  const D = new Float32Array(nx * ny);
  for (let i = 0; i < D.length; i++) D[i] = mask[i] ? 1e9 : 0;
  const a = 1, b = Math.SQRT2;
  for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const i = y * nx + x; if (!D[i]) continue;
    D[i] = Math.min(D[i], D[i - 1] + a, D[i - nx] + a, D[i - nx - 1] + b, D[i - nx + 1] + b);
  }
  for (let y = ny - 2; y > 0; y--) for (let x = nx - 2; x > 0; x--) {
    const i = y * nx + x; if (!D[i]) continue;
    D[i] = Math.min(D[i], D[i + 1] + a, D[i + nx] + a, D[i + nx + 1] + b, D[i + nx - 1] + b);
  }
  // 3. height = a round profile over that distance, smoothed so there's no ridge down the middle
  const cap = amount * Hraw, r0 = 0.06 * Hraw;
  let h = new Float32Array(nx * ny);
  for (let i = 0; i < h.length; i++) h[i] = mask[i] ? cap * (1 - Math.exp(-D[i] * cell / r0)) : 0;
  const tmp = new Float32Array(nx * ny), R = 4;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      let s = 0, n = 0;
      for (let d = -R; d <= R; d++) { const xx = x + d; if (xx >= 0 && xx < nx) { s += h[y * nx + xx]; n++; } }
      tmp[y * nx + x] = s / n;
    }
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      let s = 0, n = 0;
      for (let d = -R; d <= R; d++) { const yy = y + d; if (yy >= 0 && yy < ny) { s += tmp[yy * nx + x]; n++; } }
      h[y * nx + x] = mask[y * nx + x] ? s / n : 0;
    }
  }
  const sample = (x, y) => {
    const fx = (x - ox) / cell - 0.5, fy = (y - oy) / cell - 0.5;
    const x0 = Math.max(0, Math.min(nx - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(ny - 2, Math.floor(fy)));
    const tx = Math.min(1, Math.max(0, fx - x0)), ty = Math.min(1, Math.max(0, fy - y0));
    const i = y0 * nx + x0;
    return (h[i] * (1 - tx) + h[i + 1] * tx) * (1 - ty) + (h[i + nx] * (1 - tx) + h[i + nx + 1] * tx) * ty;
  };
  // 4. move each point out to the surface of the body
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const s = nrm.getZ(i) * 3 + (z - zc) / (bb.max.z - zc + 1e-6) >= 0 ? 1 : -1;
    // the chest sits a little fuller than the back
    p.setZ(i, zc + s * sample(x, y));
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingBox();
}

/* ---------- a structured six-panel baseball cap ---------- */
function buildHat() {
  const g = new Group();
  const RX = 1, RZ = 1.12, HT = 1.02, AW = 0.36, AH = 0.55;
  // t = angle around the head (0 = front), ph = 0 at the bottom edge .. PI/2 at the button
  const crownPt = (t, ph) => {
    const fr = (1 + Math.cos(t)) / 2;                  // 1 at the front .. 0 at the back
    const hf = Math.pow(Math.cos(ph), 1 - 0.5 * fr);   // the front panels stand up straighter
    const sp = Math.sin(ph);
    return new Vector3(Math.sin(t) * RX * hf, 0.08 * (1 - fr) * (1 - sp) + HT * sp, Math.cos(t) * RZ * hf - 0.08 * sp);
  };
  const wrapPi = (t) => { let d = t - Math.PI; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  // the opening above the strap: the bottom edge rises in a smooth arch at the back
  const archAt = (t) => { const d = Math.abs(wrapPi(t)) / AW; return d < 1 ? AH * Math.pow(1 - d * d, 0.6) : 0; };
  const T = 160, P = 44, pos = [], ind = [];
  for (let i = 0; i <= T; i++) for (let j = 0; j <= P; j++) {
    const t = i / T * Math.PI * 2, lo = archAt(t);
    const v = crownPt(t, lo + (Math.PI / 2 - lo) * j / P); pos.push(v.x, v.y, v.z);
  }
  for (let i = 0; i < T; i++) for (let j = 0; j < P; j++) {
    const a = i * (P + 1) + j, b = a + P + 1;
    ind.push(a, b, a + 1, b, b + 1, a + 1);
  }
  let crown = new BufferGeometry();
  crown.setAttribute("position", new Float32BufferAttribute(pos, 3));
  crown.setIndex(ind);
  crown = mergeVertices(crown, 1e-5);
  crown.computeVertexNormals();
  g.add(new Mesh(crown));

  // raised seams between the panels
  const outward = (v) => new Vector3(v.x, (v.y - 0.3) * 0.7, v.z).normalize().multiplyScalar(0.006).add(v);
  for (let s = 0; s < 6; s++) {
    const t = s * Math.PI / 3, pts = [];
    const start = s === 3 ? AH + 0.01 : 0.01;
    for (let k = 0; k <= 24; k++) pts.push(outward(crownPt(t, start + (Math.PI / 2 - 0.03 - start) * k / 24)));
    g.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 48, 0.009, 6, false)));
  }
  // the button on top
  const btn = new SphereGeometry(0.08, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  btn.scale(1, 0.55, 1); btn.translate(0, HT - 0.01, -0.08);
  g.add(new Mesh(btn));
  // the strap across the back opening
  const sp = [], si = [], SN = 24;
  for (let i = 0; i <= SN; i++) {
    const t = Math.PI - AW * 1.1 + (2 * AW * 1.1) * i / SN;
    const v = crownPt(t, 0);
    sp.push(v.x * 0.99, 0.0, v.z * 0.99, v.x * 0.99, 0.085, v.z * 0.99);
    if (i < SN) { const a = i * 2; si.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const strap = new BufferGeometry();
  strap.setAttribute("position", new Float32BufferAttribute(sp, 3)); strap.setIndex(si); strap.computeVertexNormals();
  g.add(new Mesh(strap));

  // the brim: a D shape out from the front, pre-curved, with some thickness
  const U = 64, V = 16, TB = Math.PI * 0.47, TH = 0.03, top = [], bot = [];
  for (let i = 0; i <= U; i++) {
    const u = i / U * 2 - 1, t = u * TB;
    const ix = Math.sin(t) * RX * 0.995, iz = Math.cos(t) * RZ * 0.995;
    const xo = Math.sin(t) * 1.03, zo = Math.cos(t) * RZ + 0.95 * Math.sqrt(Math.max(0, 1 - u * u));
    const len = Math.hypot(xo - ix, zo - iz);
    for (let j = 0; j <= V; j++) {
      const v = j / V, d = len * v;
      const x = ix + (xo - ix) * v, z = iz + (zo - iz) * v;
      const y = -d * (0.14 + 0.42 * u * u);
      top.push(x, y, z); bot.push(x, y - TH, z);
    }
  }
  const bp = top.concat(bot), bi = [], off = (U + 1) * (V + 1);
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) {
    const a = i * (V + 1) + j, b = a + V + 1;
    bi.push(a, a + 1, b, b, a + 1, b + 1);
    bi.push(off + a, off + b, off + a + 1, off + b, off + b + 1, off + a + 1);
  }
  for (let i = 0; i < U; i++) { // rounded front edge
    const a = i * (V + 1) + V, b = a + V + 1;
    bi.push(a, b, off + a, off + a, b, off + b);
  }
  const brim = new BufferGeometry();
  brim.setAttribute("position", new Float32BufferAttribute(bp, 3)); brim.setIndex(bi); brim.computeVertexNormals();
  g.add(new Mesh(brim));
  return g;
}

/* ---------- a canvas tote, filled out like it has things in it ---------- */
function buildTote() {
  const g = new Group();
  const body = new BoxGeometry(1, 1, 0.1, 40, 40, 4);
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const cx = Math.max(0, Math.cos(Math.PI * x)), cy = Math.max(0, Math.cos(Math.PI * (y + 0.08) * 0.92));
    const puff = 0.15 * Math.pow(cx, 0.55) * Math.pow(cy, 0.5);
    p.setZ(i, Math.sign(z) * (0.01 + puff));
  }
  body.computeVertexNormals();
  g.add(new Mesh(body));
  for (const side of [1, -1]) {
    const pts = [];
    for (let k = 0; k <= 20; k++) {
      const t = k / 20 * Math.PI;
      pts.push(new Vector3(-Math.cos(t) * 0.17, 0.47 + Math.sin(t) * 0.42, side * (0.025 + 0.02 * Math.sin(t))));
    }
    g.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 48, 0.02, 10, false)));
  }
  return g;
}

function buildTowel() {
  return new Mesh(new RoundedBoxGeometry(1, 1.13, 0.1, 4, 0.035));
}

/* ---------- the material: fabric + photo + color + design, projected ---------- */
function makeMaterial(u) {
  const m = new MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.9, metalness: 0, side: DoubleSide,
    sheen: 0.15, sheenRoughness: 0.85, sheenColor: new Color(0xffffff)   // soft fabric glow at the edges
  });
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
uniform sampler2D uInsideF; uniform vec3 uInsideCol;
uniform float uHasB; uniform float uPhotoOn; uniform float uRefF; uniform float uRefB; uniform vec2 uMin; uniform vec2 uSize;
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }`)
      .replace("#include <map_fragment>", `
vec2 uvF = (vObjPos.xy - uMin) / uSize;
vec2 uvB = vec2(1.0 - uvF.x, uvF.y);
float nz = normalize(vObjN).z;
float wF = smoothstep(0.0, 0.45, nz);
float wB = smoothstep(0.0, 0.45, -nz);
bool inside = uvF.x > 0.0 && uvF.x < 1.0 && uvF.y > 0.0 && uvF.y < 1.0;
vec4 pF = inside ? texture2D(uPhotoF, uvF) : vec4(0.0);
vec4 pB = inside ? texture2D(uPhotoB, uvB) : vec4(0.0);
vec2 o1 = vec2(0.012, 0.0), o2 = vec2(0.0, 0.012);
float mF = min(min(texture2D(uPhotoF, uvF + o1).a, texture2D(uPhotoF, uvF - o1).a), min(texture2D(uPhotoF, uvF + o2).a, texture2D(uPhotoF, uvF - o2).a));
float mB = min(min(texture2D(uPhotoB, uvB + o1).a, texture2D(uPhotoB, uvB - o1).a), min(texture2D(uPhotoB, uvB + o2).a, texture2D(uPhotoB, uvB - o2).a));
pF.a = min(pF.a, mF); pB.a = min(pB.a, mB);
// the photo's folds and seams, as a brightness multiplier around 1 (the 3D lights do the rest)
// each photo's folds relative to its own average brightness, so front and back match
float sF = clamp(pow(lum(pF.rgb) / uRefF, 1.2), 0.3, 1.12);
float sB = clamp(pow(lum(pB.rgb) / uRefB, 1.2), 0.3, 1.12);
// fade out near the photo's outline, where its edge pixels are light
float eF = pow(pF.a, 6.0), eB = pow(pB.a, 6.0);
float aF = wF * eF * uPhotoOn, aB = wB * eB * uHasB * uPhotoOn;
float base = mix(0.8, 1.0, uPhotoOn); // plain fabric a shade below pure white
float shade = mix(base, sF, aF);
shade = mix(shade, sB, aB * (1.0 - aF));
// the inside of the hood / neck stays a neutral fabric color
float ins = inside ? texture2D(uInsideF, uvF).r * aF : 0.0;
diffuseColor.rgb = mix(diffuseColor.rgb, uInsideCol, ins);
diffuseColor.rgb *= shade;
vec4 dF = inside ? texture2D(uArtF, uvF) : vec4(0.0);
vec4 dB = inside ? texture2D(uArtB, uvB) : vec4(0.0);
diffuseColor.rgb = mix(diffuseColor.rgb, dF.rgb * mix(1.0, sF, 0.7 * uPhotoOn), dF.a * smoothstep(0.0, 0.25, nz));
diffuseColor.rgb = mix(diffuseColor.rgb, dB.rgb * mix(1.0, sB, 0.7 * uPhotoOn), dB.a * smoothstep(0.0, 0.25, -nz));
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
// white where the photo shows the inside of the item (outline in photo pixels)
function insideMask(img, pts) {
  if (!pts || !pts.length) return blank;
  const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext("2d");
  g.filter = "blur(1.5px)"; g.fillStyle = "#fff"; g.beginPath();
  pts.forEach((p, i) => g[i ? "lineTo" : "moveTo"](p[0], p[1]));
  g.closePath(); g.fill();
  return c;
}
// the average brightness of a product photo (where the item is)
function photoLevel(img) {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d"); x.drawImage(img, 0, 0, 64, 64);
  const d = x.getImageData(0, 0, 64, 64).data; let s = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { s += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255; n++; }
  return n ? Math.pow(s / n, 1.0) : 0.9;
}
function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
// a soft shadow under the item, so it doesn't float in space
function shadowTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d"), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(40,30,20,0.42)"); gr.addColorStop(0.55, "rgba(40,30,20,0.16)"); gr.addColorStop(1, "rgba(40,30,20,0)");
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

/* ---------- open a viewer ----------
   opts: { shape, color, photoFront, photoBack, artFront, artBack, onSlow } */
export async function open(container, opts) {
  const def = MODELS[opts.shape];
  if (!def) throw new Error("No 3D model for " + opts.shape);

  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;     // keeps garment colors true
  renderer.toneMappingExposure = 1.0;
  aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  container.appendChild(renderer.domElement);
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.05, 50);

  // even light all around (a soft fill from every direction)
  const amb = new AmbientLight(0xffffff, 2.1); scene.add(amb);
  // the same light from front, back and both sides, so every angle is well lit
  for (const [x, z] of [[0, 4], [0, -4], [4, 0], [-4, 0]]) {
    const l = new DirectionalLight(0xffffff, 0.85); l.position.set(x, 2.2, z); scene.add(l);
  }
  const topL = new DirectionalLight(0xffffff, 0.55); topL.position.set(0, 5, 0.5); scene.add(topL);

  const [imgF, imgB] = await Promise.all([loadImage(opts.photoFront), opts.photoBack ? loadImage(opts.photoBack) : null]);
  const u = {
    uPhotoF: { value: tex(imgF) }, uPhotoB: { value: imgB ? tex(imgB) : tex(blank) }, uHasB: { value: imgB ? 1 : 0 },
    uPhotoOn: { value: def.photo === false ? 0 : 1 },
    uRefF: { value: photoLevel(imgF) }, uRefB: { value: imgB ? photoLevel(imgB) : 1 },
    uInsideF: { value: tex(insideMask(imgF, opts.insideFront)) },
    uInsideCol: { value: new Color(opts.insideColor || "#ffffff") },
    uArtF: { value: tex(opts.artFront || blank) }, uArtB: { value: tex(opts.artBack || blank) },
    uMin: { value: new Vector2() }, uSize: { value: new Vector2(1, 1) }
  };
  const mat = makeMaterial(u);
  function paintColor(hex) {
    mat.color.set(hex);
    // sheen is a lighter version of the fabric color
    mat.sheenColor.copy(mat.color).lerp(new Color(0xffffff), 0.25);
  }
  paintColor(opts.color || "#ffffff");

  let obj;
  if (def.glb) obj = (await new GLTFLoader().loadAsync(def.glb)).scene;
  else obj = def.build();
  if (def.inflate) inflate(obj, def.inflate);
  obj.traverse((o) => { if (o.isMesh) o.material = mat; });

  // Fit the model to the photo: height 1, width matching the photo's
  // proportions, centered — so the projected photo lands where it should.
  const pivot = new Group(); pivot.add(obj); scene.add(pivot);
  let box = new Box3().setFromObject(obj), sz = box.getSize(new Vector3());
  const aspect = imgF.naturalWidth / imgF.naturalHeight;
  const sx = def.glb ? (aspect / (sz.x / sz.y)) / sz.y : 1 / sz.y;
  obj.scale.set(sx, 1 / sz.y, 1 / sz.y);
  box = new Box3().setFromObject(obj); const c = box.getCenter(new Vector3());
  obj.position.sub(c);
  obj.updateMatrixWorld(true);
  // projection box in the model's own coordinates
  const inv = obj.matrixWorld.clone().invert();
  const fb = new Box3().setFromObject(obj);
  const lo = new Vector3(fb.min.x, fb.min.y, 0).applyMatrix4(inv), hi = new Vector3(fb.max.x, fb.max.y, 0).applyMatrix4(inv);
  u.uMin.value.set(Math.min(lo.x, hi.x), Math.min(lo.y, hi.y));
  u.uSize.value.set(Math.abs(hi.x - lo.x), Math.abs(hi.y - lo.y));

  const fitSize = fb.getSize(new Vector3());
  const shTex = shadowTexture();
  const shadow = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(fitSize.x * 1.15, Math.max(fitSize.z * 2.2, 0.35), 1);
  shadow.position.y = fb.min.y - (def.worn ? 0.07 : 0.004);
  scene.add(shadow);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true; controls.dampingFactor = 0.09;
  controls.minPolarAngle = Math.PI * 0.28; controls.maxPolarAngle = Math.PI * (def.worn ? 0.58 : 0.62);
  // how far back the camera sits so the whole item fits at any angle
  const halfW = Math.hypot(fitSize.x, fitSize.z) / 2, halfH = fitSize.y / 2, halfD = Math.max(fitSize.x, fitSize.z) / 2;
  function fitDistance() {
    const t = Math.tan(MathUtils.degToRad(camera.fov / 2));
    return (Math.max(halfH * 1.3 / t, halfW * 1.12 / (t * camera.aspect)) + halfD) * (def.fit || 1);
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
    if (!fitted) { camera.position.set(0, (def.elev || 0.1) * d, d); fitted = true; }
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
    renderer.render(scene, camera);
    if (times.length < 200) times.push(t);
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
    const gaps = []; for (let i = 1; i < times.length; i++) gaps.push(times[i] - times[i - 1]);
    gaps.sort((a, b) => a - b);
    const med = gaps.length ? gaps[gaps.length >> 1] : 0;
    api.frameMs = med;
    if (!wasHidden && gaps.length > 10 && med > 45 && opts.onSlow) opts.onSlow(med);
  } };
  request();

  const api = {
    frameMs: 0,
    setColor(hex) { paintColor(hex); request(); },
    setArt(front, back) {
      u.uArtF.value.dispose(); u.uArtB.value.dispose();
      u.uArtF.value = tex(front || blank); u.uArtB.value = tex(back || blank);
      request();
    },
    view(side) { turnTo(side === "back" ? Math.PI : 0); },
    reset() { const d = fitDistance(); camera.position.set(0, (def.elev || 0.1) * d, d); controls.update(); request(); },
    close() {
      closed = true; ro.disconnect(); controls.dispose(); document.removeEventListener("visibilitychange", onVis);
      scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      mat.dispose(); shadow.material.dispose(); shTex.dispose();
      Object.values(u).forEach((x) => x.value && x.value.dispose && x.value.dispose());
      renderer.dispose(); renderer.domElement.remove();
    }
  };
  return api;
}
