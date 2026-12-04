/* =====================================================================
 * Angel Nails — Three.js stage for the landing page
 *
 * One fixed, transparent WebGL canvas sits behind the page. As the
 * visitor scrolls, every section with [data-scene] asks the stage for a
 * "formation": the iridescent gel blob and ten glossy press-on nails
 * glide, swoop and spin from one arrangement to the next. Formations can
 * lock onto a DOM element ([data-anchor]) so the 3D always lines up with
 * the responsive layout.
 *
 *   hero   – nails orbit the gel drop beside the headline
 *   halo   – a tilted ring behind the glass "why" cards
 *   fan    – pinned: a swatch fan that opens and gets painted, blade by blade
 *   wave   – a ribbon under the booking steps
 *   helix  – a double helix behind the service cards
 *   drift  – nails peek from the page edges around the gallery
 *   petals – nails fall like petals behind the reviews
 *   bloom  – a flower of nails blooms beside "Our Story"
 *   rest   – everything settles into the background
 * ===================================================================== */

import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.187.0/+esm";

const TAU = Math.PI * 2;
const CAM_Z = 11;
const FOV = 32;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (v) => v - Math.floor(v);
const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => {
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt));

function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------------------------------------------
 * Palette & nail line-up
 * ------------------------------------------------------------- */

const FINISH = {
  solid: [2, 3],
  french: [0.74, 0.79],
  ombre: [0.28, 1.0],
};

// `base`/`tip` are worn in the hero; `swatch` is the colour each blade is
// painted with while the swatch fan is pinned (left → right gradient).
const NAILS = [
  { shape: "almond", base: "#f4b8c8", tip: "#fff8f6", finish: "french", swatch: "#fde1e8" },
  { shape: "oval", base: "#e27d9b", finish: "solid", swatch: "#f8c4d2" },
  { shape: "coffin", base: "#efcbbb", tip: "#e27d9b", finish: "ombre", swatch: "#f3a5bb" },
  { shape: "stiletto", base: "#a8405f", finish: "solid", swatch: "#e7849f" },
  { shape: "almond", base: "#fbf1ef", finish: "solid", swatch: "#d9617f", chrome: true },
  { shape: "oval", base: "#f4b8c8", tip: "#ffffff", finish: "ombre", swatch: "#bd4268" },
  { shape: "coffin", base: "#ecd0b4", finish: "solid", swatch: "#c2324e", chrome: true },
  { shape: "almond", base: "#c68aa8", finish: "solid", swatch: "#9c4f80" },
  { shape: "stiletto", base: "#e27d9b", tip: "#a8405f", finish: "ombre", swatch: "#c9a3d4" },
  { shape: "oval", base: "#efcbbb", tip: "#fff8f6", finish: "french", swatch: "#ead2b4", chrome: true },
];

// Gel colours the hero chips switch between (light → deep).
const HERO_THEMES = [
  ["#f9cdd9", "#dc7896"], // Nails & Gelish
  ["#ecd0ea", "#a2659a"], // Lashes & Brows
  ["#fcdcc8", "#e3907f"], // Waxing & Facial
  ["#f1ebfb", "#a597d6"], // IPL Hair Removal
];

const BLOB_COLORS = {
  halo: ["#f9d2dc", "#e3869f"],
  fan: ["#fffaf7", "#ead2da"],
  wave: ["#f9dfd0", "#e59f9d"],
  helix: ["#f7c3d2", "#c8597b"],
  drift: ["#f7e4d2", "#e3a3b4"],
  petals: ["#f4d8ee", "#d68aae"],
  bloom: ["#f9e4cd", "#df859f"],
  rest: ["#fcebf0", "#e6a6b9"],
};

const GLITTER_COLORS = ["#d97a96", "#c9a27a", "#e8a2b6", "#b85a72", "#d6b07c", "#f0b2c4", "#a95f8d"];

/* ---------------------------------------------------------------
 * Geometry: a curved, lens-profiled press-on nail
 * ------------------------------------------------------------- */

const cuticle = (v) => (v < 0.13 ? Math.sqrt(Math.max(0, 1 - Math.pow(1 - v / 0.13, 2))) : 1);

const SHAPES = {
  almond: (v) => cuticle(v) * (v < 0.48 ? 1 : Math.pow(Math.max(0, 1 - Math.pow((v - 0.48) / 0.52, 2)), 0.78)),
  oval: (v) => cuticle(v) * (v < 0.6 ? 1 : Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.6) / 0.4, 2)))),
  coffin: (v) =>
    cuticle(v) *
    (v < 0.42 ? 1 : 1 - (0.42 * (v - 0.42)) / 0.58) *
    (v > 0.95 ? Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.95) / 0.05, 2))) : 1),
  stiletto: (v) => cuticle(v) * (v < 0.3 ? 1 : Math.pow(Math.max(0, 1 - (v - 0.3) / 0.7), 0.85)),
};

function buildNailGeometry(profile, { width = 0.58, thickness = 0.08, curve = 1.25, rows = 46, cols = 28 } = {}) {
  const positions = new Float32Array((rows + 1) * cols * 3);
  const indices = [];
  let o = 0;
  for (let j = 0; j <= rows; j++) {
    const v = 0.002 + (j / rows) * 0.996;
    const w = profile(v);
    const hw = w * width * 0.5;
    const taper = Math.pow(Math.max(w, 1e-4), 0.45);
    const arch = -0.07 * Math.pow((v - 0.42) * 1.6, 2);
    for (let k = 0; k < cols; k++) {
      const th = (k / cols) * TAU;
      const c = Math.cos(th);
      const s = Math.sin(th);
      const x = hw * c;
      const lens = 0.5 * thickness * taper * Math.sign(s) * Math.pow(Math.abs(s), 0.55);
      positions[o++] = x;
      positions[o++] = v - 0.5;
      positions[o++] = lens - curve * x * x + arch;
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let k = 0; k < cols; k++) {
      const a = j * cols + k;
      const b = j * cols + ((k + 1) % cols);
      const c = (j + 1) * cols + k;
      const d = (j + 1) * cols + ((k + 1) % cols);
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/* ---------------------------------------------------------------
 * Shaders
 * ------------------------------------------------------------- */

const SIMPLEX_NOISE = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0)) +
    i.y + vec4(0.0, i1.y, i2.y, 1.0)) +
    i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

function makeBlobMaterial(uniforms) {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.16,
    metalness: 0.0,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    iridescence: 1,
    iridescenceIOR: 1.28,
    iridescenceThicknessMinimum: 140,
    iridescenceThicknessMaximum: 460,
    sheen: 0.5,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color("#ffd3de"),
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform float uTime;
        uniform float uAmp;
        uniform float uFreq;
        varying vec3 vBlobPos;
        ${SIMPLEX_NOISE}
        vec3 blobDisplace(vec3 p) {
          vec3 n = normalize(p);
          float d = snoise(n * uFreq + vec3(0.0, uTime * 0.2, uTime * 0.12));
          d += 0.16 * snoise(n * uFreq * 2.0 - vec3(uTime * 0.15));
          return n * (1.0 + d * uAmp);
        }`
      )
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `
        vec3 bN = normalize(position);
        vec3 bT = normalize(cross(bN, abs(bN.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
        vec3 bB = normalize(cross(bN, bT));
        vec3 bP0 = blobDisplace(position);
        vec3 bP1 = blobDisplace(bN + bT * 0.015);
        vec3 bP2 = blobDisplace(bN + bB * 0.015);
        vec3 objectNormal = normalize(cross(bP1 - bP0, bP2 - bP0));`
      )
      .replace("#include <begin_vertex>", "vec3 transformed = bP0;\nvBlobPos = bP0;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec3 uColA;\nuniform vec3 uColB;\nvarying vec3 vBlobPos;"
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        float blobMix = smoothstep(-1.15, 1.15, vBlobPos.y * 0.85 + vBlobPos.x * 0.35);
        diffuseColor.rgb = mix(uColB, uColA, blobMix);`
      );
  };
  return material;
}

function makeNailMaterial(def, uniforms) {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: def.chrome ? 0.14 : 0.24,
    metalness: def.chrome ? 0.5 : 0.0,
    clearcoat: 1,
    clearcoatRoughness: 0.035,
    iridescence: def.chrome ? 0.85 : 0.2,
    iridescenceIOR: 1.4,
    iridescenceThicknessMinimum: 160,
    iridescenceThicknessMaximum: 520,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vNailV;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvNailV = position.y + 0.5;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        varying float vNailV;
        uniform vec3 uBaseA;
        uniform vec3 uTipA;
        uniform vec2 uTipRangeA;
        uniform vec3 uBaseB;
        uniform vec3 uTipB;
        uniform vec2 uTipRangeB;
        uniform float uPaint;
        uniform float uIntro;`
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        vec3 lacquerA = mix(uBaseA, uTipA, smoothstep(uTipRangeA.x, uTipRangeA.y, vNailV));
        vec3 lacquerB = mix(uBaseB, uTipB, smoothstep(uTipRangeB.x, uTipRangeB.y, vNailV));
        float paintMask = 1.0 - smoothstep(uPaint - 0.05, uPaint + 0.05, vNailV);
        float introMask = 1.0 - smoothstep(uIntro - 0.05, uIntro + 0.05, vNailV);
        vec3 bareNail = vec3(0.93, 0.78, 0.74);
        diffuseColor.rgb = mix(bareNail, mix(lacquerA, lacquerB, paintMask), introMask);
        float wetEdge = 1.0 - smoothstep(0.0, 0.035, abs(vNailV - uPaint));
        wetEdge *= step(0.0, uPaint) * step(uPaint, 1.0);
        diffuseColor.rgb += wetEdge * 0.2;`
      );
  };
  return material;
}

function makeGlitterMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uScroll;
      uniform float uPR;
      uniform float uCamZ;
      uniform vec2 uSpan;
      attribute vec3 aSeed;
      attribute vec3 aColor;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        float z = position.z;
        float k = (uCamZ - z) / uCamZ;
        float hh = uSpan.y * k * 1.15;
        float y = position.y * hh + uScroll * 0.5 * (0.55 + 0.45 * aSeed.z);
        y = mod(y + hh, 2.0 * hh) - hh;
        float x = position.x * uSpan.x * k * 1.04 + sin(uTime * 0.35 + aSeed.y * 6.2831) * 0.08;
        vec4 mv = modelViewMatrix * vec4(x, y, z, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.5 + 0.5 * sin(uTime * (1.1 + aSeed.z * 2.6) + aSeed.y * 31.0);
        vTwinkle = tw * tw * tw;
        gl_PointSize = aSeed.x * uPR * (0.55 + 0.9 * vTwinkle) * (uCamZ / -mv.z);
        vColor = aColor;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        float core = smoothstep(0.2, 0.0, d);
        float rays = max(0.0, 1.0 - abs(uv.x) * 14.0) * max(0.0, 1.0 - abs(uv.y) * 2.2)
                   + max(0.0, 1.0 - abs(uv.y) * 14.0) * max(0.0, 1.0 - abs(uv.x) * 2.2);
        float a = (core * 0.85 + rays * 0.6 * vTwinkle) * smoothstep(0.5, 0.32, d);
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor, a * (0.35 + 0.65 * vTwinkle));
      }`,
  });
}

/* ---------------------------------------------------------------
 * Studio lighting: a soft pink cyclorama + softboxes, baked to PMREM
 * ------------------------------------------------------------- */

function buildEnvironment(renderer) {
  const env = new THREE.Scene();
  const disposables = [];
  const skyGeometry = new THREE.SphereGeometry(20, 48, 24);
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 top = vec3(1.0, 0.975, 0.97);
        vec3 mid = vec3(0.96, 0.82, 0.86);
        vec3 low = vec3(0.78, 0.52, 0.61);
        vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.6)) : mix(mid, low, pow(-h, 0.7));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  env.add(new THREE.Mesh(skyGeometry, skyMaterial));
  disposables.push(skyGeometry, skyMaterial);

  const panel = (w, h, x, y, z, color, intensity) => {
    const geometry = new THREE.PlaneGeometry(w, h);
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    env.add(mesh);
    disposables.push(geometry, material);
  };
  panel(12, 5, 2, 12, 8, 0xffffff, 6); // key softbox, above and in front
  panel(3, 12, -14, 2, 4, 0xfff1f4, 4); // tall strip on the left
  panel(3, 10, 14, 1, -3, 0xffe4ec, 3); // rim from behind right
  panel(10, 3, 0, -10, 6, 0xffb6c9, 1.6); // pink bounce from below

  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(env, 0.03).texture;
  pmrem.dispose();
  disposables.forEach((item) => item.dispose());
  return texture;
}

/* ---------------------------------------------------------------
 * Scene
 * ------------------------------------------------------------- */

export async function initScene({ container, state, pinProgress }) {
  if (!container) return null;

  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const compact = coarse || Math.min(window.innerWidth, window.innerHeight) < 700;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  let dpr = Math.min(window.devicePixelRatio || 1, compact ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.domElement.setAttribute("aria-hidden", "true");

  const scene = new THREE.Scene();
  scene.environment = buildEnvironment(renderer);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);
  camera.position.set(0, 0, CAM_Z);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.1);
  keyLight.position.set(4, 6, 8);
  scene.add(keyLight);

  /* ---------- view metrics ---------- */
  const view = { w: 1, h: 1, halfW: 1, halfH: 1, S: 1, L: 1, portrait: false };
  const measureView = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    view.w = w;
    view.h = h;
    view.halfH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * CAM_Z;
    view.halfW = view.halfH * camera.aspect;
    view.portrait = w / h < 0.9;
    view.S = Math.min(view.halfW, view.halfH);
    view.L = view.portrait ? view.S * 0.3 : view.S * 0.19;
  };

  /* ---------- gel blob ---------- */
  const blobUniforms = {
    uTime: { value: 0 },
    uAmp: { value: 0.16 },
    uFreq: { value: 0.72 },
    uColA: { value: new THREE.Color(HERO_THEMES[0][0]) },
    uColB: { value: new THREE.Color(HERO_THEMES[0][1]) },
  };
  const blob = new THREE.Mesh(
    new THREE.SphereGeometry(1, compact ? 112 : 160, compact ? 84 : 120),
    makeBlobMaterial(blobUniforms)
  );
  blob.frustumCulled = false;
  scene.add(blob);

  /* ---------- nails ---------- */
  const rand = seededRandom(20260412);
  const geometries = {};
  const nails = NAILS.map((def, i) => {
    const geometry = geometries[def.shape] || (geometries[def.shape] = buildNailGeometry(SHAPES[def.shape]));
    const heroRange = FINISH[def.finish] || FINISH.solid;
    const uniforms = {
      uBaseA: { value: new THREE.Color(def.base) },
      uTipA: { value: new THREE.Color(def.tip || def.base) },
      uTipRangeA: { value: new THREE.Vector2(heroRange[0], heroRange[1]) },
      uBaseB: { value: new THREE.Color(def.swatch) },
      uTipB: { value: new THREE.Color(def.swatch) },
      uTipRangeB: { value: new THREE.Vector2(FINISH.solid[0], FINISH.solid[1]) },
      uPaint: { value: -0.12 },
      uIntro: { value: -0.12 },
    };
    const mesh = new THREE.Mesh(geometry, makeNailMaterial(def, uniforms));
    scene.add(mesh);
    const axis = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    return {
      mesh,
      uniforms,
      axis,
      seed: { a: rand(), b: rand(), c: rand(), d: rand(), e: rand(), f: rand(), dir: rand() > 0.5 ? 1 : -1 },
      introFrom: new THREE.Vector3(rand() - 0.5, rand() - 0.5, 0).normalize(),
    };
  });
  const N = nails.length;

  /* ---------- pearls & gems (instanced) ---------- */
  const makeField = (count, kind) => {
    const items = [];
    for (let j = 0; j < count; j++) {
      const side = rand() > 0.5 ? 1 : -1;
      items.push({
        nx: side * (0.28 + 0.72 * Math.sqrt(rand())),
        ny: rand() * 2 - 1,
        z: -5 + rand() * 5.2,
        size: kind === "pearl" ? 0.018 + rand() * 0.03 : 0.022 + rand() * 0.022,
        speed: 0.6 + rand() * 0.8,
        phase: rand() * TAU,
        rx: (rand() - 0.5) * 1.6,
        ry: (rand() - 0.5) * 1.6,
      });
    }
    return items;
  };

  const pearlField = makeField(compact ? 9 : 16, "pearl");
  const pearls = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 28, 18),
    new THREE.MeshPhysicalMaterial({
      color: "#fff4f1",
      roughness: 0.26,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      iridescence: 0.9,
      iridescenceIOR: 1.5,
      iridescenceThicknessMinimum: 250,
      iridescenceThicknessMaximum: 600,
      sheen: 1,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color("#ffc7d6"),
    }),
    pearlField.length
  );
  pearls.frustumCulled = false;
  scene.add(pearls);

  const gemField = makeField(compact ? 6 : 11, "gem");
  const gemGeometry = new THREE.OctahedronGeometry(1, 0);
  gemGeometry.scale(0.78, 1.25, 0.78);
  const gems = new THREE.InstancedMesh(
    gemGeometry,
    new THREE.MeshPhysicalMaterial({
      color: "#ffd6e2",
      roughness: 0.06,
      metalness: 0.85,
      iridescence: 1,
      iridescenceIOR: 1.8,
      flatShading: true,
    }),
    gemField.length
  );
  gems.frustumCulled = false;
  scene.add(gems);

  /* ---------- glitter ---------- */
  const glitterCount = compact ? 170 : 420;
  const gPositions = new Float32Array(glitterCount * 3);
  const gSeeds = new Float32Array(glitterCount * 3);
  const gColors = new Float32Array(glitterCount * 3);
  const tmpColor = new THREE.Color();
  for (let j = 0; j < glitterCount; j++) {
    gPositions[j * 3] = rand() * 2 - 1;
    gPositions[j * 3 + 1] = rand() * 2 - 1;
    gPositions[j * 3 + 2] = -6 + rand() * 7.5;
    gSeeds[j * 3] = 5 + Math.pow(rand(), 2.2) * 15;
    gSeeds[j * 3 + 1] = rand();
    gSeeds[j * 3 + 2] = rand();
    // ShaderMaterial writes straight to the canvas, so keep sRGB values.
    tmpColor.setStyle(GLITTER_COLORS[j % GLITTER_COLORS.length], THREE.SRGBColorSpace);
    tmpColor.getRGB(tmpColor, THREE.SRGBColorSpace);
    gColors[j * 3] = tmpColor.r;
    gColors[j * 3 + 1] = tmpColor.g;
    gColors[j * 3 + 2] = tmpColor.b;
  }
  const glitterGeometry = new THREE.BufferGeometry();
  glitterGeometry.setAttribute("position", new THREE.BufferAttribute(gPositions, 3));
  glitterGeometry.setAttribute("aSeed", new THREE.BufferAttribute(gSeeds, 3));
  glitterGeometry.setAttribute("aColor", new THREE.BufferAttribute(gColors, 3));
  const glitterUniforms = {
    uTime: { value: 0 },
    uScroll: { value: 0 },
    uPR: { value: dpr },
    uCamZ: { value: CAM_Z },
    uSpan: { value: new THREE.Vector2(1, 1) },
  };
  const glitter = new THREE.Points(glitterGeometry, makeGlitterMaterial(glitterUniforms));
  glitter.frustumCulled = false;
  glitter.renderOrder = 2;
  scene.add(glitter);

  /* ---------- DOM hooks ---------- */
  const sections = Array.from(document.querySelectorAll("[data-scene]")).map((el) => ({
    el,
    name: el.dataset.scene,
    top: 0,
    height: 1,
  }));
  const anchors = {};
  document.querySelectorAll("[data-anchor]").forEach((el) => {
    anchors[el.dataset.anchor] = el;
  });

  const measureSections = () => {
    const y = window.scrollY;
    sections.forEach((s) => {
      const r = s.el.getBoundingClientRect();
      s.top = r.top + y;
      s.height = Math.max(1, r.height);
    });
  };

  // DOM rect → world rect on the plane at depth z (camera looks down -z).
  const anchorRect = (name, z = 0) => {
    const el = anchors[name];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    const k = (CAM_Z - z) / CAM_Z;
    return {
      x: (((r.left + r.width / 2) / view.w) * 2 - 1) * view.halfW * k,
      y: -(((r.top + r.height / 2) / view.h) * 2 - 1) * view.halfH * k,
      w: (r.width / view.w) * 2 * view.halfW * k,
      h: (r.height / view.h) * 2 * view.halfH * k,
    };
  };

  /* ---------- formations ---------- */
  const euler = new THREE.Euler();
  const mat4 = new THREE.Matrix4();
  const axisX = new THREE.Vector3();
  const axisY = new THREE.Vector3();
  const axisZ = new THREE.Vector3();
  const quatTmp = new THREE.Quaternion();
  const unitX = new THREE.Vector3(1, 0, 0);

  const blobOf = (o, x, y, z, r, amp, colors) => {
    o.pos.set(x, y, z);
    o.r = r;
    o.amp = amp;
    o.colA.set(colors[0]);
    o.colB.set(colors[1]);
  };

  const FORMATIONS = {
    hero: {
      anchor: "hero",
      blob(o, c) {
        const A = c.anchor;
        const r = A ? Math.min(A.w, A.h) * (view.portrait ? 0.3 : 0.32) : view.S * 0.3;
        o.pos.set(A ? A.x : view.halfW * 0.45, A ? A.y : 0, 0);
        o.r = r;
        o.amp = 0.17;
        o.colA.copy(heroColA);
        o.colB.copy(heroColB);
      },
      nail(i, o, c, n) {
        const s = n.seed;
        const r = c.blob.r;
        const ang = s.a * TAU + c.time * 0.16 * s.dir + c.p * 2.2;
        const elev = (s.b - 0.5) * 1.7;
        const R = r * (view.portrait ? 1.35 + 0.35 * s.c : 1.5 + 0.55 * s.c);
        o.pos.set(
          c.blob.pos.x + Math.cos(ang) * Math.cos(elev) * R * 1.05,
          c.blob.pos.y + Math.sin(elev) * R * 0.95 + Math.sin(c.time * 0.8 + s.d * 6) * r * 0.05,
          Math.sin(ang) * Math.cos(elev) * R
        );
        // Keep the lacquered face mostly toward the camera so they read as nails.
        euler.set(
          -0.25 + Math.sin(c.time * 0.35 * (0.6 + s.e) + s.a * 6) * 0.4,
          Math.sin(c.time * 0.4 * (0.6 + s.f) + s.b * 6) * 0.9,
          s.c * TAU + c.time * 0.12 * s.dir
        );
        o.q.setFromEuler(euler);
        o.s = 1;
        o.flat = 1;
      },
    },

    halo: {
      anchor: "halo",
      blob(o, c) {
        const A = c.anchor;
        blobOf(o, A ? A.x : 0, A ? A.y : 0, -1.4, view.S * (view.portrait ? 0.45 : 0.36), 0.2, BLOB_COLORS.halo);
      },
      nail(i, o, c) {
        const tilt = 0.42;
        const Rr = view.portrait ? view.halfW * 0.92 : Math.min(view.halfW * 0.62, view.S * 1.55);
        const th = (i / N) * TAU + c.time * 0.16 + c.p * 2.6;
        const lx = Math.cos(th) * Rr;
        const lz = Math.sin(th) * Rr;
        o.pos.set(c.blob.pos.x + lx, c.blob.pos.y - lz * Math.sin(tilt), c.blob.pos.z + lz * Math.cos(tilt));
        euler.set(0, Math.PI / 2 - th, 0.35);
        o.q.setFromEuler(euler);
        quatTmp.setFromAxisAngle(unitX, tilt);
        o.q.premultiply(quatTmp);
        o.s = 1.1;
        o.flat = 1;
      },
    },

    fan: {
      anchor: "fan",
      layout(c) {
        const A = c.anchor || { x: view.halfW * 0.45, y: 0, w: view.halfW * 0.8, h: view.halfH * 1.2 };
        const blade = Math.min(A.h * 0.6, A.w * (view.portrait ? 0.5 : 0.47));
        return { A, blade, pivotX: A.x, pivotY: A.y - blade * 0.5 };
      },
      blob(o, c) {
        const f = this.layout(c);
        blobOf(o, f.pivotX, f.pivotY, 0.25 + N * 0.06 + 0.2, f.blade * 0.085, 0.05, BLOB_COLORS.fan);
      },
      nail(i, o, c) {
        const f = this.layout(c);
        const open = smoothstep(0.0, 0.16, c.pin);
        const spread = view.portrait ? 2.4 : 2.6;
        const a = (i / (N - 1) - 0.5) * spread * open + Math.sin(c.time * 0.8 + i * 0.5) * 0.012;
        const d = f.blade * 0.62;
        o.pos.set(f.pivotX + Math.sin(a) * d, f.pivotY + Math.cos(a) * d, 0.25 + i * 0.06);
        euler.set(-0.1, c.ptr.x * 0.2, -a);
        o.q.setFromEuler(euler);
        o.s = f.blade / view.L;
        o.flat = 0.35;
        o.sx = 0.62;
      },
    },

    wave: {
      anchor: "wave",
      blob(o) {
        blobOf(o, view.halfW * 0.78, view.halfH * 0.45, -3, view.S * 0.14, 0.22, BLOB_COLORS.wave);
      },
      nail(i, o, c) {
        const A = c.anchor;
        const u = i / (N - 1);
        if (view.portrait) {
          const top = A ? A.y + A.h * 0.45 : view.halfH * 0.6;
          const bottom = A ? A.y - A.h * 0.45 : -view.halfH * 0.6;
          // Hug the right edge so the ribbon never sits on the step labels.
          o.pos.set(
            view.halfW * 0.98 + Math.sin(c.time * 1.4 + i * 0.9) * view.L * 0.25,
            lerp(top, bottom, u),
            -0.6
          );
        } else {
          const span = view.halfW * 0.86;
          const base = A ? A.y - A.h * 0.5 - view.L * 1.15 : -view.halfH * 0.35;
          o.pos.set(
            lerp(-span, span, u) + (c.p - 0.5) * view.L * 2,
            base + Math.sin(c.time * 1.6 + i * 0.75) * view.L * 0.35,
            -0.5
          );
        }
        euler.set(0.3 * Math.sin(c.time + i), c.time * 0.6 + i * 0.5, 0.4 * Math.sin(c.time * 1.3 + i * 0.8));
        o.q.setFromEuler(euler);
        o.s = view.portrait ? 0.75 : 0.9;
        o.flat = 1;
      },
    },

    helix: {
      anchor: "helix",
      blob(o, c) {
        const A = c.anchor;
        blobOf(o, 0, A ? A.y * 0.6 : 0, -3, view.S * (view.portrait ? 0.42 : 0.34), 0.22, BLOB_COLORS.helix);
      },
      nail(i, o, c) {
        const z0 = -1.8;
        const k = (CAM_Z - z0) / CAM_Z;
        const Rh = (view.portrait ? view.halfW * 0.82 : Math.min(view.halfW * 0.6, view.halfH * 1.25)) * k;
        const span = view.halfH * k * 2.5;
        const ph = fract(i / N + c.p * 0.5 + c.time * 0.012);
        const ang = (i / N) * TAU * 2 + c.time * 0.25 + c.p * 4.5;
        o.pos.set(Math.cos(ang) * Rh, (ph - 0.5) * span, z0 + Math.sin(ang) * Rh * 0.6);
        euler.set(0.25, Math.PI / 2 - ang, 0.45);
        o.q.setFromEuler(euler);
        o.s = 1.1;
        o.flat = 1;
      },
    },

    drift: {
      blob(o) {
        blobOf(o, -view.halfW * 0.72, view.halfH * 0.55, -3.5, view.S * 0.2, 0.2, BLOB_COLORS.drift);
      },
      nail(i, o, c, n) {
        const s = n.seed;
        const side = i % 2 === 0 ? -1 : 1;
        const z = -0.6 - s.c * 1.8;
        const k = (CAM_Z - z) / CAM_Z;
        const edge = view.portrait ? 1.0 + 0.06 * s.a : 0.86 + 0.08 * s.a;
        const row = Math.floor(i / 2) / (N / 2 - 1);
        o.pos.set(
          side * view.halfW * k * edge,
          ((row - 0.5) * 1.7 - (c.p - 0.5) * 0.7) * view.halfH * k + Math.sin(c.time * 0.6 + i) * 0.12,
          z
        );
        euler.set(c.time * 0.2 + s.a * 6, c.time * 0.25 * s.dir + s.b * 6, s.c * 6);
        o.q.setFromEuler(euler);
        o.s = 1;
        o.flat = 1;
      },
    },

    petals: {
      anchor: "petals",
      blob(o, c) {
        const A = c.anchor;
        blobOf(o, 0, A ? A.y : 0, -3, view.S * (view.portrait ? 0.42 : 0.32), 0.2, BLOB_COLORS.petals);
      },
      nail(i, o, c, n) {
        const s = n.seed;
        const z = -0.8 - s.c * 2.2;
        const k = (CAM_Z - z) / CAM_Z;
        const fall = fract(s.b + c.time * 0.035 + c.p * 0.9);
        o.pos.set(
          (s.a * 2 - 1) * view.halfW * k * 0.95 + Math.sin(c.time * 0.9 + i) * 0.25,
          (0.5 - fall) * 2.5 * view.halfH * k,
          z
        );
        euler.set(
          Math.sin(c.time * 1.1 + i) * 0.9,
          c.time * 0.6 * s.dir + i,
          Math.cos(c.time * 0.9 + i * 2) * 0.7
        );
        o.q.setFromEuler(euler);
        o.s = 0.95;
        o.flat = 1;
      },
    },

    bloom: {
      anchor: "bloom",
      blob(o, c) {
        const A = c.anchor;
        const r = A ? Math.min(A.w, A.h) * 0.2 : view.S * 0.2;
        blobOf(o, A ? A.x : view.halfW * 0.5, A ? A.y : 0, 0, r, 0.15, BLOB_COLORS.bloom);
      },
      nail(i, o, c) {
        const A = c.anchor;
        const r = c.blob.r;
        const scale = A ? Math.min(1.5, Math.max(0.9, (Math.min(A.w, A.h) * 0.3) / view.L)) : 1.2;
        const len = view.L * scale;
        const open = smoothstep(0.05, 0.42, c.p);
        const lean = lerp(1.2, 0.42, open);
        const a = (i / N) * TAU + c.time * 0.12;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        axisY.set(ca * Math.cos(lean), sa * Math.cos(lean), Math.sin(lean));
        axisX.set(sa, -ca, 0);
        axisZ.crossVectors(axisX, axisY);
        mat4.makeBasis(axisX, axisY, axisZ);
        o.q.setFromRotationMatrix(mat4);
        o.pos.set(
          c.blob.pos.x + ca * r * 0.8 + axisY.x * len * 0.5,
          c.blob.pos.y + sa * r * 0.8 + axisY.y * len * 0.5,
          c.blob.pos.z + axisY.z * len * 0.5
        );
        o.s = scale;
        o.flat = 0.8;
      },
    },

    rest: {
      blob(o) {
        blobOf(o, -view.halfW * 0.62, view.halfH * 0.42, -4, view.S * 0.17, 0.2, BLOB_COLORS.rest);
      },
      nail(i, o, c, n) {
        const s = n.seed;
        const z = -3 - s.c * 3;
        const k = (CAM_Z - z) / CAM_Z;
        o.pos.set(
          (s.a * 2 - 1) * view.halfW * k * 0.9,
          (s.b * 2 - 1) * view.halfH * k * 0.8 + Math.sin(c.time * 0.4 + i) * 0.2,
          z
        );
        euler.set(c.time * 0.15 + i, c.time * 0.12 * s.dir + s.b * 6, s.a * 6);
        o.q.setFromEuler(euler);
        o.s = 0.9;
        o.flat = 1;
      },
    },
  };

  /* ---------- live state ---------- */
  const heroColA = new THREE.Color(HERO_THEMES[0][0]);
  const heroColB = new THREE.Color(HERO_THEMES[0][1]);
  const themeA = new THREE.Color();
  const themeB = new THREE.Color();

  const makeBlobState = () => ({ pos: new THREE.Vector3(), r: 1, amp: 0.16, colA: new THREE.Color(), colB: new THREE.Color() });
  const makeNailState = () => ({ pos: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1, flat: 1, sx: 1 });
  const ctxA = { time: 0, p: 0, pin: 0, anchor: null, ptr: null, blob: makeBlobState() };
  const ctxB = { time: 0, p: 0, pin: 0, anchor: null, ptr: null, blob: makeBlobState() };
  const nailA = makeNailState();
  const nailB = makeNailState();
  const spinQ = new THREE.Quaternion();
  const outPos = new THREE.Vector3();
  const outQ = new THREE.Quaternion();
  const dummy = new THREE.Object3D();

  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  let centerS = window.scrollY + window.innerHeight * 0.5;
  let pinS = 0;
  let lastScroll = window.scrollY;
  let velS = 0;
  let time = 0;
  let introStart = -1;
  let frameAcc = 0;
  let frameCount = 0;
  let measureCountdown = 0;
  let running = true;
  let rafId = 0;
  let lostCallback = null;

  const onPointer = (event) => {
    ptr.tx = (event.clientX / window.innerWidth) * 2 - 1;
    ptr.ty = (event.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener("pointermove", onPointer, { passive: true });

  const sectionAt = (c) => {
    let k = 0;
    for (let i = 0; i < sections.length; i++) if (c >= sections[i].top) k = i;
    return k;
  };
  const localOf = (i, c) => clamp((c - sections[i].top) / sections[i].height);

  const prepareContext = (ctx, index) => {
    const section = sections[index];
    const formation = FORMATIONS[section.name] || FORMATIONS.rest;
    ctx.time = time;
    ctx.p = localOf(index, centerS);
    ctx.pin = pinS;
    ctx.ptr = ptr;
    ctx.anchor = formation.anchor ? anchorRect(formation.anchor) : null;
    formation.blob(ctx.blob, ctx);
    return formation;
  };

  const update = (dt) => {
    time += dt;
    if (introStart < 0) introStart = time;
    const intro = clamp((time - introStart) / 2.8);

    if (--measureCountdown <= 0) {
      measureSections();
      measureCountdown = 60;
    }

    // Scroll, velocity, pointer
    const scrollY = window.scrollY;
    const center = scrollY + window.innerHeight * 0.5;
    centerS = damp(centerS, center, 6, dt);
    pinS = damp(pinS, pinProgress(state.pinEl), 7, dt);
    const vel = (scrollY - lastScroll) / Math.max(dt, 1e-3);
    lastScroll = scrollY;
    velS = damp(velS, vel, 5, dt);
    ptr.x = damp(ptr.x, ptr.tx, 3, dt);
    ptr.y = damp(ptr.y, ptr.ty, 3, dt);
    const velNorm = clamp(velS / 2400, -1, 1);

    // Hero chip theme
    const theme = HERO_THEMES[state.heroTheme] || HERO_THEMES[0];
    themeA.set(theme[0]);
    themeB.set(theme[1]);
    heroColA.lerp(themeA, 1 - Math.exp(-3 * dt));
    heroColB.lerp(themeB, 1 - Math.exp(-3 * dt));

    // Which two formations are we between?
    const k = sectionAt(centerS);
    const t = k + localOf(k, centerS);
    const u = t - 0.5;
    const base = Math.floor(u);
    const w = smoothstep(0.18, 0.82, u - base);
    const ia = clamp(base, 0, sections.length - 1);
    const ib = clamp(base + 1, 0, sections.length - 1);
    const fa = prepareContext(ctxA, ia);
    const fb = prepareContext(ctxB, ib);

    // Blob
    const bw = easeInOutCubic(w);
    const bSwoop = Math.sin(Math.PI * bw);
    blob.position.lerpVectors(ctxA.blob.pos, ctxB.blob.pos, bw);
    blob.position.z += bSwoop * view.S * 0.25;
    const breathe = 1 + Math.sin(time * 1.3) * 0.015;
    const blobIntro = easeOutBack(clamp(intro * 1.7));
    blob.scale.setScalar(Math.max(1e-4, lerp(ctxA.blob.r, ctxB.blob.r, bw) * breathe * blobIntro));
    blob.rotation.y += dt * (0.15 + Math.abs(velNorm) * 0.8);
    blob.rotation.x = damp(blob.rotation.x, ptr.y * 0.35, 3, dt);
    blobUniforms.uTime.value = time;
    blobUniforms.uAmp.value = lerp(ctxA.blob.amp, ctxB.blob.amp, bw) + Math.abs(velNorm) * 0.16 + bSwoop * 0.06;
    blobUniforms.uColA.value.lerpColors(ctxA.blob.colA, ctxB.blob.colA, bw);
    blobUniforms.uColB.value.lerpColors(ctxA.blob.colB, ctxB.blob.colB, bw);

    // Swatch painting progress while the fan is pinned
    const paintQ = clamp((pinS - 0.2) / 0.6);

    // Nails
    const stagger = 0.35;
    for (let i = 0; i < N; i++) {
      const nail = nails[i];
      nailA.sx = 1;
      nailB.sx = 1;
      fa.nail(i, nailA, ctxA, nail);
      fb.nail(i, nailB, ctxB, nail);
      const wi = easeInOutCubic(clamp(w * (1 + stagger) - stagger * (i / (N - 1))));
      const swoop = Math.sin(Math.PI * wi);

      outPos.lerpVectors(nailA.pos, nailB.pos, wi);
      outPos.z += swoop * view.S * 0.55;
      outPos.y += swoop * view.S * 0.15 * (nail.seed.a - 0.5);
      outQ.slerpQuaternions(nailA.q, nailB.q, wi);
      if (swoop > 1e-3) {
        spinQ.setFromAxisAngle(nail.axis, swoop * 2.4);
        outQ.multiply(spinQ);
      }
      if (Math.abs(velNorm) > 1e-3) {
        spinQ.setFromAxisAngle(nail.axis, velNorm * 0.7);
        outQ.multiply(spinQ);
      }
      let scale = lerp(nailA.s, nailB.s, wi);
      const flat = lerp(nailA.flat, nailB.flat, wi);
      const narrow = lerp(nailA.sx, nailB.sx, wi);

      // Intro: nails fly in from around the gel and paint themselves.
      const li = clamp((intro - 0.12 - i * 0.035) / 0.42);
      if (li < 1) {
        const e = easeOutCubic(li);
        outPos.x += nail.introFrom.x * view.S * 1.6 * (1 - e);
        outPos.y += nail.introFrom.y * view.S * 1.6 * (1 - e);
        outPos.z += view.S * 1.4 * (1 - e);
        scale *= Math.max(0, easeOutBack(li));
      }
      nail.uniforms.uIntro.value = -0.12 + clamp((intro - 0.32 - i * 0.04) / 0.38) * 1.24;
      nail.uniforms.uPaint.value = -0.12 + clamp((paintQ * 5 - Math.floor(i / 2)) * 1.6) * 1.24;

      nail.mesh.position.copy(outPos);
      nail.mesh.quaternion.copy(outQ);
      const size = view.L * scale;
      nail.mesh.scale.set(size * narrow, size, size * flat);
      nail.mesh.visible = size > 1e-4;
    }

    // Pearls, gems & glitter drift with a depth-aware parallax
    const worldScroll = (scrollY / view.h) * 2 * view.halfH;
    const fieldUpdate = (mesh, field, spin) => {
      for (let j = 0; j < field.length; j++) {
        const it = field[j];
        const kz = (CAM_Z - it.z) / CAM_Z;
        const hh = view.halfH * kz * 1.15;
        let y = it.ny * hh + worldScroll * 0.5 * it.speed * 0.6;
        y = ((((y + hh) % (2 * hh)) + 2 * hh) % (2 * hh)) - hh;
        dummy.position.set(it.nx * view.halfW * kz * 1.02 + Math.sin(time * 0.3 + it.phase) * 0.1, y, it.z);
        dummy.rotation.set(time * it.rx * spin, time * it.ry * spin, 0);
        dummy.scale.setScalar(view.S * it.size * clamp(intro * 1.4));
        dummy.updateMatrix();
        mesh.setMatrixAt(j, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    fieldUpdate(pearls, pearlField, 0.3);
    fieldUpdate(gems, gemField, 1);

    glitterUniforms.uTime.value = time;
    glitterUniforms.uScroll.value = worldScroll;
    glitterUniforms.uSpan.value.set(view.halfW, view.halfH);

    // Camera parallax
    camera.position.x = damp(camera.position.x, ptr.x * 0.45, 2.5, dt);
    camera.position.y = damp(camera.position.y, -ptr.y * 0.28 + velNorm * -0.15, 2.5, dt);
    camera.lookAt(0, 0, 0);
  };

  const adaptQuality = (dt) => {
    frameAcc += dt;
    frameCount += 1;
    if (frameCount < 90) return;
    const avg = frameAcc / frameCount;
    frameAcc = 0;
    frameCount = 0;
    if (avg > 1 / 38 && dpr > 1) {
      dpr = Math.max(1, dpr - 0.25);
      renderer.setPixelRatio(dpr);
      glitterUniforms.uPR.value = dpr;
      measureView();
    }
  };

  let last = performance.now();
  const frame = (now) => {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    update(dt);
    renderer.render(scene, camera);
    adaptQuality(dt);
  };

  /* ---------- lifecycle ---------- */
  const resizeObserver = new ResizeObserver(() => {
    measureView();
    measureCountdown = 0;
  });
  resizeObserver.observe(container);
  const bodyObserver = new ResizeObserver(() => {
    measureCountdown = 0;
  });
  bodyObserver.observe(document.body);

  renderer.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    running = false;
    cancelAnimationFrame(rafId);
    if (lostCallback) lostCallback();
  });

  container.appendChild(renderer.domElement);
  measureView();
  measureSections();

  // Compile every program up front (in parallel where supported) so the
  // first scroll never hitches on a shader compile.
  update(0);
  if (renderer.compileAsync) {
    await renderer.compileAsync(scene, camera);
  } else {
    renderer.compile(scene, camera);
  }
  last = performance.now();
  time = 0;
  introStart = -1;
  update(0);
  renderer.render(scene, camera);
  rafId = requestAnimationFrame(frame);

  return {
    onContextLost(callback) {
      lostCallback = callback;
    },
    destroy() {
      running = false;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      bodyObserver.disconnect();
      window.removeEventListener("pointermove", onPointer);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
