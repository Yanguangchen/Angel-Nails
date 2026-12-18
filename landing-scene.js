/* =====================================================================
 * Angel Nails — Three.js stage for the landing page
 *
 * One transparent WebGL canvas sits behind the wide layout. As the
 * visitor scrolls, every section with [data-scene] asks the stage for a
 * "formation": ten glossy press-on nails, pearls and glitter glide and
 * turn slowly from one arrangement to the next. Formations can
 * lock onto a DOM element ([data-anchor]) so the 3D always lines up with
 * the responsive layout.
 *
 *   hero   – an arched set of five gel nails beside the headline
 *   halo   – a tilted ring behind the glass "why" cards
 *   fan    – pinned: a swatch fan that opens and gets painted, blade by blade
 *   wave   – a ribbon under the booking steps
 *   helix  – a double helix behind the service cards
 *   drift  – nails peek from the page edges around the gallery
 *   petals – nails fall like petals behind the reviews
 *   bloom  – a flower of nails, with a pearl heart, beside "Our Story"
 *   rest   – everything settles into the background
 * ===================================================================== */

import * as THREE from "./vendor/three.min.js";

const TAU = Math.PI * 2;
const CAM_Z = 11;
const FOV = 32;
// Overall pace of the idle motion (orbits, tumbles, falling petals).
const PACE = 0.55;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (v) => v - Math.floor(v);
const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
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

const NUDE = "#c88480";
const WINE = "#590619";
const ROSE = "#bf344d";
const CHAMPAGNE = "#efc28f";
const WHITE = "#f8f7f3";
const PATTERN = { solid: 0, french: 1, marble: 2, velvet: 3, pearl: 4 };

// The first five press-ons form the hero. All ten move into the halo and
// change finishes as the swatch fan opens. Each triplet describes the base,
// accent and fine detail colours for a finish.
const NAILS = [
  { shape: "almond", wear: ["solid", WINE], paint: ["velvet", "#121026", "#8273ab", WHITE] },
  { shape: "almond", wear: ["velvet", WINE, ROSE, CHAMPAGNE], paint: ["marble", "#9299bd", "#342c56", WHITE] },
  { shape: "almond", wear: ["marble", "#f1c4bd", "#ab5862", CHAMPAGNE], paint: ["pearl", "#577282", "#aec3d8", WHITE] },
  { shape: "almond", wear: ["french", NUDE, WINE, CHAMPAGNE], paint: ["velvet", "#082d2d", "#32a094", CHAMPAGNE] },
  { shape: "almond", wear: ["velvet", WINE, ROSE, CHAMPAGNE], paint: ["marble", "#d0deca", "#487b6f", CHAMPAGNE] },
  { shape: "oval", wear: ["solid", WINE], paint: ["french", NUDE, WHITE, CHAMPAGNE] },
  { shape: "round", wear: ["marble", "#f1ccc1", "#ad6160", CHAMPAGNE], paint: ["pearl", "#b57f6a", "#f9cfbe", WHITE] },
  { shape: "oval", wear: ["velvet", WINE, ROSE, CHAMPAGNE], paint: ["velvet", "#86341d", "#fc9e56", CHAMPAGNE] },
  { shape: "round", wear: ["french", NUDE, WHITE, CHAMPAGNE], paint: ["marble", "#e88885", "#720f26", CHAMPAGNE] },
  { shape: "oval", wear: ["solid", WINE], paint: ["velvet", "#2e0718", "#9c2648", CHAMPAGNE] },
];

const GLITTER_COLORS = [CHAMPAGNE, NUDE, "#a55a47", "#e4ac9a"];
const GEM_COLORS = [CHAMPAGNE, "#dca089", "#bd9575"];

/* ---------------------------------------------------------------
 * Geometry: a curved, lens-profiled press-on nail
 * ------------------------------------------------------------- */

// Half width in units of nail length. The free edge tapers gradually to a
// rounded point, while the broader cuticle has a short elliptical return.
function halfWidth(v, shape) {
  const base = Math.sqrt(1 - Math.max(0, 1 - v / 0.19) ** 2);
  const start = shape === "almond" ? 0.325 : shape === "oval" ? 0.4 : 0.58;
  const t = Math.max(0, (v - start) / (1 - start));
  const tip = Math.sqrt(Math.max(0, 1 - t * t));
  const taper = shape === "almond" ? 1 - 0.21 * t * t : 1 - 0.18 * t;
  return (shape === "almond" ? 0.204 : 0.235) * base * tip * taper;
}

// A continuously curved C-section, with a thicker apex over the stress area.
// Use the same surface for the shell and the bases of the raised nail art.
function surface(x, v, side, shape = "almond") {
  const half = halfWidth(v, shape);
  const radius = 0.292 + 0.02 * v;
  const crown = Math.sqrt(radius * radius - x * x) - radius;
  const apex = 0.032 - 0.235 * (v - 0.4) ** 2;
  const gel = 0.009 + 0.013 * Math.sin(Math.PI * v);
  const edge = Math.max(0, (half * half - x * x) / 0.04);
  return crown + apex + side * gel * Math.pow(edge, 0.29);
}

function buildNailGeometry(shape, rows = 76, cols = 64) {
  const positions = new Float32Array((rows + 1) * cols * 3);
  const indices = [];
  let o = 0;
  for (let j = 0; j <= rows; j++) {
    // Concentrate rings at the rounded cuticle and free edge.
    const v = 0.5 - 0.5 * Math.cos(Math.PI * j / rows);
    const hw = halfWidth(v, shape);
    for (let k = 0; k < cols; k++) {
      const x = hw * Math.cos(k / cols * TAU);
      positions[o++] = x;
      positions[o++] = v - 0.5;
      positions[o++] = surface(x, v, k < cols / 2 ? 1 : -1, shape);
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
  // The collapsed end rings share one normal at each pole.
  const normals = geometry.attributes.normal;
  for (let k = 0; k < cols; k++) {
    normals.setXYZ(k, 0, -1, 0);
    normals.setXYZ(rows * cols + k, 0, 1, 0);
  }
  geometry.computeBoundingSphere();
  return geometry;
}

/* ---------------------------------------------------------------
 * Shaders
 * ------------------------------------------------------------- */

// Procedural nail art. `p` is the flat nail blank: x across (±0.235 at the
// widest point), y from cuticle (0) to free edge (1).
const NAIL_ART = /* glsl */ `
  float nailAA(float edge, float x) {
    float w = max(fwidth(x), 1e-4) * 0.75;
    return smoothstep(edge - w, edge + w, x);
  }
  float nailHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float nailNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(nailHash(i), nailHash(i + vec2(1.0, 0.0)), f.x),
      mix(nailHash(i + vec2(0.0, 1.0)), nailHash(i + vec2(1.0, 1.0)), f.x),
      f.y);
  }
  float nailFbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int k = 0; k < 4; k++) {
      s += a * nailNoise(p);
      p = p * 2.03 + 7.1;
      a *= 0.5;
    }
    return s;
  }

  vec3 nailArt(int id, vec3 c1, vec3 c2, vec3 c3, vec2 p, vec3 surfaceNormal) {
    vec3 col = c1;
    float u = p.x / 0.2;
    if (id == ${PATTERN.french}) {
      // French tip with a fine accent line under the smile
      float smile = 0.795 - 0.42 * u * u;
      float thread = 1.0 - nailAA(0.005, abs(p.y - smile + 0.022));
      vec3 jelly = mix(c1, vec3(0.9, 0.59, 0.51), 0.62 * smoothstep(0.15, 0.8, p.y));
      col = mix(mix(jelly, c3, thread), c2, nailAA(smile, p.y));
    } else if (id == ${PATTERN.marble}) {
      // Rose quartz: overlapping milky washes and flakes caught in the veins.
      float haze = nailFbm(p * vec2(4.5, 3.0));
      float vein = p.y + p.x * 0.55 + 0.38 * nailFbm(p * vec2(6.0, 4.5));
      float seam = abs(fract(vein * 2.45) - 0.5);
      float gold = (1.0 - nailAA(0.095, seam)) * smoothstep(0.42, 0.64, nailNoise(p * 83.0));
      col = mix(c1, c2, smoothstep(0.22, 0.87, haze) * 0.92);
      col = mix(col, vec3(1.0, 0.8, 0.73), 0.5 * exp(-seam * 13.0));
      col = mix(col, c3 * 1.36, gold);
    } else if (id == ${PATTERN.velvet}) {
      // Magnetic pigment catches a narrow band of light as the nail turns.
      vec3 eye = normalize(vViewPosition);
      vec3 n = normalize(surfaceNormal);
      float d = p.y - 0.48 + 0.59 * p.x + 0.22 * (n.x + eye.x);
      float grain = nailHash(floor(p * 320.0));
      float band = exp(-28.0 * d * d);
      // Filter the individual metallic flakes into a soft glow at a distance.
      float detail = 1.0 - smoothstep(0.004, 0.016, fwidth(p.y));
      float shimmer = mix(0.5, grain, detail);
      col = mix(c1, c2, band * (0.32 + 0.62 * shimmer));
      col += c3 * band * (0.015 + 0.65 * pow(grain, 18.0) * detail);
    } else if (id == ${PATTERN.pearl}) {
      float fibre = nailNoise(p * vec2(146.0, 5.0));
      float sheen = dot(normalize(surfaceNormal), normalize(vec3(-0.35, 0.1, 1.0)));
      col = mix(c1, c2, smoothstep(0.48, 1.0, sheen));
      col += c3 * pow(max(sheen, 0.0), 18.0) * (0.04 + 0.25 * fibre);
    }
    return col;
  }
`;

function makeNailMaterial(uniforms) {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.38, specularIntensity: 0.28,
    clearcoat: 1, clearcoatRoughness: 0.065,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vNailP;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvNailP = vec2(position.x, position.y + 0.5);");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        varying vec2 vNailP;
        uniform float uPatA;
        uniform vec3 uA1;
        uniform vec3 uA2;
        uniform vec3 uA3;
        uniform float uPatB;
        uniform vec3 uB1;
        uniform vec3 uB2;
        uniform vec3 uB3;
        uniform float uPaint;
        uniform float uBloom;
        ${NAIL_ART}`
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        float nailV = vNailP.y;
        vec3 artA = nailArt(int(uPatA + 0.5), uA1, uA2, uA3, vNailP, vNormal);
        vec3 artB = nailArt(int(uPatB + 0.5), uB1, uB2, uB3, vNailP, vNormal);
        float paintMask = 1.0 - smoothstep(uPaint - 0.05, uPaint + 0.05, nailV);
        // Pigment pools around the rim, thinning towards the apex.
        float facing = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
        vec3 lacquer = mix(artA, artB, paintMask);
        diffuseColor.rgb = lacquer * (0.23 + 0.81 * facing * facing);
        diffuseColor.rgb *= 0.982 + 0.036 * nailNoise(vNailP * vec2(90.0, 8.0));
        float flower = length(vNailP - vec2(-0.023, 0.45));
        diffuseColor.rgb *= 1.0 - uBloom * 0.67 * exp(-38.0 * flower * flower);
        float wetEdge = 1.0 - smoothstep(0.0, 0.035, abs(nailV - uPaint));
        wetEdge *= step(0.0, uPaint) * step(uPaint, 1.0);
        diffuseColor.rgb += wetEdge * 0.2;`
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        // A pair of strip lights reflected in the final layer of clear gel.
        // Analytic edges keep the reflection crisp even in a close-up.
        vec3 ray = reflect(-normalize(vViewPosition), normal);
        vec2 q = vec2(atan(ray.x, ray.z), ray.y);
        q.x += 0.018 * (nailNoise(vNailP * 30.0) - 0.5);
        float blur = 0.015 + 0.55 * fwidth(q.x);
        float edge = abs(q.x + 0.52) - 0.051 + 0.055 * abs(q.y - 0.135);
        float key = 1.0 - smoothstep(-blur, blur, edge);
        float strip = 1.0 - smoothstep(0.012, 0.018 + blur, abs(q.x + 0.68));
        float mask = 1.0 - smoothstep(0.225, 0.33, abs(q.y - 0.135));
        vec2 offset = (q - vec2(-0.39, 0.37)) * vec2(11.0, 14.0);
        float catchlight = exp(-dot(offset, offset));
        float rim = exp(-140.0 * pow(abs(q.x - 1.72), 2.0));
        float windowLight = exp(-18.0 * pow(abs(q.x - 0.45), 2.0)) * smoothstep(-0.1, 0.42, q.y);
        outgoingLight += vec3(0.2, 0.18, 0.19) * windowLight;
        outgoingLight += vec3(1.0, 0.98, 0.96) * ((key + 0.35 * strip) * mask * 1.28 + 0.38 * rim + 0.55 * catchlight);
        #include <opaque_fragment>`
      );
  };
  return material;
}

// Sculpt the petals on the C-curve so even the outside edges meet the gel.
function blossom(cx, cy, radius) {
  const petals = [];
  const indices = [];
  const rings = 14, segments = 18;
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5 + 0.23;
    const length = radius * (1 + Math.sin(3 * a) * 0.085);
    for (let j = 0; j <= rings; j++) {
      const t = j / rings;
      const w = Math.sin(Math.PI * t) ** 0.55 * (0.16 + 0.28 * t);
      for (let k = 0; k < segments; k++) {
        const side = Math.cos(TAU * k / segments);
        const u = w * side;
        const v = t - 0.08 * Math.exp(-side * side * 7) * t ** 5;
        const x = cx + length * (u * Math.cos(a) - v * Math.sin(a));
        const y = cy + length * (u * Math.sin(a) + v * Math.cos(a));
        const ridge = 0.09 * (1 - Math.exp(-side * side * 9)) + 0.07 * t;
        const z = surface(x, y, 1) + length * (ridge + 0.47 * w * Math.sin(TAU * k / segments));
        const b = petals.length / 3;
        petals.push(x, y - 0.5, z);
        const next = k === segments - 1 ? b - k : b + 1;
        if (j < rings) indices.push(b, b + segments, next, next, b + segments, next + segments);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(petals), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addJewellery(mesh, index) {
  const setting = new THREE.Object3D();
  mesh.add(setting);
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xffc573, metalness: 1, roughness: 0.17 });
  const pearl = new THREE.MeshPhysicalMaterial({
    color: 0xfff3e6, roughness: 0.28, clearcoat: 0.7, iridescence: 0.28,
  });
  const beads = [];
  if (index === 2) {
    setting.add(new THREE.Mesh(blossom(-0.023, 0.45, 0.158), pearl));
    beads.push([-0.023, 0.45, 0.032]);
    for (let k = 0; k < 9; k++) {
      const a = k * TAU / 9;
      beads.push([-0.023 + 0.043 * Math.cos(a), 0.45 + 0.043 * Math.sin(a), 0.011]);
    }
    beads.push([0.075, 0.61, 0.016], [0.04, 0.68, 0.009], [-0.105, 0.24, 0.014]);
  } else if (index === 0) {
    // Graduated microbeads follow the cuticle.
    for (let i = -5; i <= 5; i++) {
      const a = i * 0.2;
      beads.push([0.166 * Math.sin(a), 0.21 - 0.16 * Math.cos(a), 0.017 - Math.abs(i) * 0.0017]);
    }
  } else {
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.032, 24, 16), pearl);
    gem.position.set(0, -0.39, surface(0, 0.11, 1) + 0.016);
    setting.add(gem);
    beads.push([-0.053, 0.12, 0.013], [0.053, 0.12, 0.013], [0, 0.17, 0.009]);
  }
  const spheres = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 10), gold, beads.length);
  const placement = new THREE.Matrix4();
  beads.forEach(([x, v, r], i) => {
    placement.makeScale(r, r, r).setPosition(x, v - 0.5, surface(x, v, 1) + r * 0.54);
    spheres.setMatrixAt(i, placement);
  });
  setting.add(spheres);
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
        float y = position.y * hh + uScroll * 0.3 * (0.55 + 0.45 * aSeed.z);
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
        vec3 top = vec3(0.88, 0.80, 0.78);
        vec3 mid = vec3(0.24, 0.20, 0.22);
        vec3 low = vec3(0.11, 0.065, 0.07);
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
  // Narrow strip reflections trace the C-curve of the gel.
  panel(2.8, 10, -6, 2, 8, 0xfffafa, 2.5);
  panel(3, 8, 7, 4, 3, 0xffe8de, 1.8);
  panel(2, 9, 10, 1, -3, 0xf2f7ff, 6);
  panel(11, 6, 1, 10, 3, 0xfffafa, 3.8);
  panel(9, 4, 0, -8, 5, 0xffe4dc, 1.3);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(env, 0).texture;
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

  const keyLight = new THREE.DirectionalLight(0xfff8f4, 1.3);
  keyLight.position.set(-5, 6, 8);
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
    view.portrait = state.inlineScenes.matches || w / h < 0.9;
    view.S = Math.min(view.halfW, view.halfH);
    view.L = view.portrait ? view.S * 0.3 : view.S * 0.19;
  };

  /* ---------- nails ---------- */
  const rand = seededRandom(20260412);
  // A soft footprint beneath each press-on, fading as the set lifts on scroll.
  const shadowPlane = new THREE.PlaneGeometry(1.2, 1.75);
  const shadowMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { strength: { value: 1 } },
    vertexShader: `
      varying vec2 local;
      void main() {
        local = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 local;
      uniform float strength;
      void main() {
        vec2 d = local * vec2(4.1, 1.95);
        d.y += 0.12;
        float ambient = exp(-dot(d, d) * 1.45);
        float dist = length(vec2(local.x, max(0.0, abs(local.y + 0.04) - 0.22)));
        float contact = 1.0 - smoothstep(0.03, 0.29, dist);
        gl_FragColor = vec4(0.25, 0.055, 0.06, strength * (0.22 * ambient + 0.39 * contact));
      }`,
  });
  const geometries = {};
  const nails = NAILS.map((def, i) => {
    const geometry = geometries[def.shape] || (geometries[def.shape] = buildNailGeometry(def.shape));
    const design = ([pattern, c1, c2, c3 = c2], key) => ({
      [`uPat${key}`]: { value: PATTERN[pattern] ?? PATTERN.solid },
      [`u${key}1`]: { value: new THREE.Color(c1) },
      [`u${key}2`]: { value: new THREE.Color(c2) },
      [`u${key}3`]: { value: new THREE.Color(c3) },
    });
    const uniforms = {
      ...design(def.wear, "A"),
      ...design(def.paint, "B"),
      uPaint: { value: -0.12 },
      uBloom: { value: 0 },
    };
    const mesh = new THREE.Mesh(geometry, makeNailMaterial(uniforms));
    if (i === 0 || i === 2 || i === 3) addJewellery(mesh, i);
    const shadow = new THREE.Mesh(shadowPlane, shadowMaterial);
    scene.add(mesh, shadow);
    const axis = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    return {
      mesh,
      shadow,
      uniforms,
      axis,
      seed: { a: rand(), b: rand(), c: rand(), d: rand(), e: rand(), f: rand(), dir: rand() > 0.5 ? 1 : -1 },
    };
  });
  const N = nails.length;

  /* ---------- pearls & gems (instanced) ---------- */
  const makeField = (count, kind) => {
    const items = [];
    for (let j = 0; j < count; j++) {
      const side = rand() > 0.5 ? 1 : -1;
      items.push({
        nx: side * (0.85 + 0.15 * rand()),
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

  const pearlField = makeField(compact ? 4 : 9, "pearl");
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

  // A single pearl that rivets the swatch fan and sits at the heart of the bloom.
  const heart = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), pearls.material.clone());
  heart.visible = false;
  scene.add(heart);

  const gemField = makeField(compact ? 3 : 6, "gem");
  const gemGeometry = new THREE.OctahedronGeometry(1, 0);
  gemGeometry.scale(0.78, 1.25, 0.78);
  const gems = new THREE.InstancedMesh(
    gemGeometry,
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.06,
      metalness: 0.85,
      iridescence: 0.25,
      iridescenceIOR: 1.8,
      flatShading: true,
    }),
    gemField.length
  );
  const gemColor = new THREE.Color();
  gemField.forEach((_, j) => gems.setColorAt(j, gemColor.set(GEM_COLORS[j % GEM_COLORS.length])));
  gems.frustumCulled = false;
  scene.add(gems);

  /* ---------- glitter ---------- */
  const glitterCount = compact ? 54 : 130;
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

  // Phones only have room for illustrations in the dedicated art blocks.
  // Move the same canvas into the visible block so it scrolls with the DOM,
  // including during fast swipes when WebGL cannot keep up with scrolling.
  const inlineSections = sections.filter(({ name }) => ["hero", "fan", "bloom"].includes(name));
  const backdrop = container.parentElement;
  const mount = (parent) => {
    if (container.parentElement === parent) return;
    parent.prepend(container);
    measureView();
  };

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
    if (state.inlineScenes.matches) return { x: 0, y: 0, w: 2 * view.halfW, h: 2 * view.halfH };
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

  const FORMATIONS = {
    hero: {
      anchor: "hero",
      center(o, c) {
        const A = c.anchor;
        o.pos.set(A ? A.x : view.halfW * 0.45, A ? A.y : 0, 0);
        o.r = A ? Math.min(A.w * (view.portrait ? 0.346 : 0.374), A.h * 0.52) : view.S * 0.45;
        o.heart = 0;
      },
      nail(i, o, c, n) {
        // One hand in close-up. The second set unfolds into the halo on scroll.
        const col = i % 5 - 2;
        const r = c.center.r;
        const wave = Math.sin(c.time * 0.83 + n.seed.d * TAU);
        const height = [0.92, 0.98, 1.06, 0.99, 0.84][i % 5];
        o.pos.set(
          c.center.pos.x + r * (col * 0.534 - (view.portrait && !state.inlineScenes.matches ? 0.1 : 0.02)),
          c.center.pos.y + r * ((view.portrait ? 0.19 : 0.42) - 0.072 * col * col + col * 0.052 + wave * 0.012),
          r * (0.028 * wave - 0.018 * col * col)
        );
        euler.set(-0.075 + wave * 0.09, col * 0.045 + Math.sin(c.time + i) * 0.14 + c.ptr.x * 0.14, -col * 0.105 + 0.09);
        o.q.setFromEuler(euler);
        o.s = i < 5 ? r * height / view.L : 0;
        o.sx = i === 0 ? 1.12 : 1;
        o.flat = 1;
      },
    },

    halo: {
      anchor: "halo",
      center(o, c) {
        const A = c.anchor;
        // Sit a touch low so the back of the ring stays clear of the heading.
        o.pos.set(A ? A.x : 0, (A ? A.y : 0) - view.S * 0.1, -1.4);
        o.r = 0;
        o.heart = 0;
      },
      nail(i, o, c) {
        const tilt = 0.32;
        const Rr = view.portrait ? view.halfW * 0.92 : Math.min(view.halfW * 0.62, view.S * 1.55);
        const th = (i / N) * TAU + c.time * 0.16 + c.p * 1.3;
        const lx = Math.cos(th) * Rr;
        const lz = Math.sin(th) * Rr;
        o.pos.set(c.center.pos.x + lx, c.center.pos.y - lz * Math.sin(tilt), c.center.pos.z + lz * Math.cos(tilt));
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
        const blade = state.inlineScenes.matches ? Math.min(A.h * 0.69, A.w * 0.404)
          : Math.min(A.h * 0.6, A.w * (view.portrait ? 0.5 : 0.47));
        return { A, blade, pivotX: A.x, pivotY: A.y - blade * 0.5 };
      },
      center(o, c) {
        const f = this.layout(c);
        o.pos.set(f.pivotX, f.pivotY, 0.25 + N * 0.06 + 0.2);
        o.r = 0;
        o.heart = f.blade * 0.075;
      },
      nail(i, o, c) {
        const f = this.layout(c);
        const open = smoothstep(0.0, 0.2, c.pin);
        const spread = view.portrait ? 2.4 : 2.6;
        const a = (i / (N - 1) - 0.5) * spread * open + Math.sin(c.time * 0.8 + i * 0.5) * 0.012;
        const d = f.blade * 0.62;
        o.pos.set(f.pivotX + Math.sin(a) * d, f.pivotY + Math.cos(a) * d, 0.25 + i * 0.06);
        euler.set(-0.1, c.ptr.x * 0.2, -a);
        o.q.setFromEuler(euler);
        o.s = f.blade / view.L;
        o.flat = 0.63;
        o.sx = 0.66;
      },
    },

    wave: {
      anchor: "wave",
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
            lerp(-span, span, u) + (c.p - 0.5) * view.L,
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
      nail(i, o, c) {
        const z0 = -1.8;
        const k = (CAM_Z - z0) / CAM_Z;
        const Rh = (view.portrait ? view.halfW * 0.82 : Math.min(view.halfW * 0.6, view.halfH * 1.25)) * k;
        const span = view.halfH * k * 2.5;
        const ph = fract(i / N + c.p * 0.3 + c.time * 0.012);
        const ang = (i / N) * TAU * 2 + c.time * 0.25 + c.p * 2.2;
        o.pos.set(Math.cos(ang) * Rh, (ph - 0.5) * span, z0 + Math.sin(ang) * Rh * 0.6);
        euler.set(0.25, Math.PI / 2 - ang, 0.45);
        o.q.setFromEuler(euler);
        o.s = 1.1;
        o.flat = 1;
      },
    },

    drift: {
      nail(i, o, c, n) {
        const s = n.seed;
        const side = i % 2 === 0 ? -1 : 1;
        const z = -0.6 - s.c * 1.8;
        const k = (CAM_Z - z) / CAM_Z;
        const edge = view.portrait ? 1.0 + 0.06 * s.a : 0.86 + 0.08 * s.a;
        const row = Math.floor(i / 2) / (N / 2 - 1);
        o.pos.set(
          side * view.halfW * k * edge,
          ((row - 0.5) * 1.7 - (c.p - 0.5) * 0.4) * view.halfH * k + Math.sin(c.time * 0.6 + i) * 0.12,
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
      nail(i, o, c, n) {
        const s = n.seed;
        const z = -0.8 - s.c * 2.2;
        const k = (CAM_Z - z) / CAM_Z;
        const fall = fract(s.b + c.time * 0.035 + c.p * 0.5);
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
      center(o, c) {
        const A = c.anchor;
        o.pos.set(A ? A.x : view.halfW * 0.5, A ? A.y : 0, 0);
        o.r = A ? Math.min(A.w, A.h) * 0.07 : view.S * 0.07;
        o.heart = o.r * 1.15;
      },
      nail(i, o, c) {
        const A = c.anchor;
        const r = c.center.r;
        const scale = A ? Math.min(1.5, Math.max(0.9, (Math.min(A.w, A.h) * 0.3) / view.L)) : 1.2;
        const len = state.inlineScenes.matches ? Math.min(A.w, A.h) * 0.32 : view.L * scale;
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
          c.center.pos.x + ca * r + axisY.x * len * 0.5,
          c.center.pos.y + sa * r + axisY.y * len * 0.5,
          c.center.pos.z + axisY.z * len * 0.5
        );
        o.s = len / view.L;
        o.flat = 0.8;
      },
    },

    rest: {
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
  const makeCenterState = () => ({ pos: new THREE.Vector3(), r: 0, heart: 0 });
  const makeNailState = () => ({ pos: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1, flat: 1, sx: 1 });
  const ctxA = { time: 0, p: 0, pin: 0, anchor: null, ptr: null, center: makeCenterState() };
  const ctxB = { time: 0, p: 0, pin: 0, anchor: null, ptr: null, center: makeCenterState() };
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
  const localOf = (section, c) => clamp((c - section.top) / section.height);

  const prepareContext = (ctx, section) => {
    const formation = FORMATIONS[section.name] || FORMATIONS.rest;
    ctx.time = time * PACE;
    ctx.p = localOf(section, centerS);
    ctx.pin = pinS;
    ctx.ptr = ptr;
    ctx.anchor = formation.anchor ? anchorRect(formation.anchor) : null;
    if (formation.center) {
      formation.center(ctx.center, ctx);
    } else {
      ctx.center.r = 0;
      ctx.center.heart = 0;
    }
    return formation;
  };

  const update = (dt) => {
    time += dt;
    const inline = state.inlineScenes.matches;
    let active;
    if (inline) {
      active = inlineSections.find(({ name }) => {
        const rect = anchors[name].getBoundingClientRect();
        return rect.bottom > 0 && rect.top < innerHeight;
      });
      if (!active) return false;
      mount(anchors[active.name]);
    } else {
      mount(backdrop);
    }

    if (--measureCountdown <= 0) {
      measureSections();
      measureCountdown = 60;
    }

    // Scroll, velocity, pointer
    const scrollY = window.scrollY;
    const center = scrollY + window.innerHeight * 0.5;
    // Low damping = the stage glides after the page instead of snapping to it.
    centerS = inline ? center : damp(centerS, center, 2.2, dt);
    pinS = inline ? pinProgress(state.pinEl) : damp(pinS, pinProgress(state.pinEl), 2.5, dt);
    const vel = (scrollY - lastScroll) / Math.max(dt, 1e-3);
    lastScroll = scrollY;
    velS = damp(velS, vel, 3, dt);
    ptr.x = damp(ptr.x, ptr.tx, 3, dt);
    ptr.y = damp(ptr.y, ptr.ty, 3, dt);
    const velNorm = inline ? 0 : clamp(velS / 2400, -1, 1);

    // Which two formations are we between?
    const k = sectionAt(centerS);
    const t = k + localOf(sections[k], centerS);
    const u = t - 0.5;
    const base = Math.floor(u);
    const w = inline ? 0 : smoothstep(0.06, 0.94, u - base);
    const ia = clamp(base, 0, sections.length - 1);
    const ib = clamp(base + 1, 0, sections.length - 1);
    const fa = prepareContext(ctxA, active || sections[ia]);
    const fb = prepareContext(ctxB, active || sections[ib]);
    if (active?.name === "bloom") {
      const r = anchors.bloom.getBoundingClientRect();
      ctxA.p = ctxB.p = clamp((innerHeight - r.top) / (innerHeight + r.height));
    }

    // Pearl heart (fan rivet / flower centre)
    const hw = easeInOutCubic(w);
    heart.position.lerpVectors(ctxA.center.pos, ctxB.center.pos, hw);
    const heartSize = lerp(ctxA.center.heart, ctxB.center.heart, hw);
    heart.scale.setScalar(Math.max(1e-4, heartSize));
    heart.visible = heartSize > 1e-3;
    heart.rotation.y += dt * 0.2;

    // Swatch painting progress while the fan is pinned
    const paintQ = clamp((pinS - 0.2) / 0.6);

    const lift = inline ? Number(active.name !== "hero") : smoothstep(0, 0.48, scrollY / view.h);
    shadowMaterial.uniforms.strength.value = 1 - lift;

    // Nails
    const stagger = 0.5;
    for (let i = 0; i < N; i++) {
      const nail = nails[i];
      nailA.sx = 1;
      nailB.sx = 1;
      fa.nail(i, nailA, ctxA, nail);
      fb.nail(i, nailB, ctxB, nail);
      const wi = easeInOutCubic(clamp(w * (1 + stagger) - stagger * (i / (N - 1))));
      const swoop = Math.sin(Math.PI * wi);

      outPos.lerpVectors(nailA.pos, nailB.pos, wi);
      outPos.z += swoop * view.S * 0.35;
      outPos.y += swoop * view.S * 0.1 * (nail.seed.a - 0.5);
      outQ.slerpQuaternions(nailA.q, nailB.q, wi);
      if (swoop > 1e-3) {
        spinQ.setFromAxisAngle(nail.axis, swoop * 1.0);
        outQ.multiply(spinQ);
      }
      if (Math.abs(velNorm) > 1e-3) {
        spinQ.setFromAxisAngle(nail.axis, velNorm * 0.25);
        outQ.multiply(spinQ);
      }
      const scale = lerp(nailA.s, nailB.s, wi);
      const flat = lerp(nailA.flat, nailB.flat, wi);
      const narrow = lerp(nailA.sx, nailB.sx, wi);

      nail.uniforms.uPaint.value = -0.12 + clamp((paintQ * 5 - Math.floor(i / 2)) * 1.6) * 1.24;

      // Hide the relief as the swatches are brushed over.
      const relief = 1 - smoothstep(0, 0.26, nail.uniforms.uPaint.value);
      if (i === 2) nail.uniforms.uBloom.value = relief;
      for (const child of nail.mesh.children) {
        child.visible = relief > 0;
        child.scale.setScalar(relief);
      }
      nail.mesh.position.copy(outPos);
      nail.mesh.quaternion.copy(outQ);
      const size = view.L * scale;
      nail.mesh.scale.set(size * narrow, size, size * flat);
      nail.mesh.visible = size > 1e-4;
      nail.shadow.visible = lift < 1 && nail.mesh.visible;
      if (nail.shadow.visible) {
        nail.shadow.position.set(outPos.x + size * 0.102, outPos.y - size * 0.08, outPos.z - size * 0.23);
        nail.shadow.rotation.z = nail.mesh.rotation.z;
        nail.shadow.scale.setScalar(size);
      }
    }

    if (inline) {
      pearls.visible = gems.visible = glitter.visible = false;
      camera.position.set(0, 0, CAM_Z);
      camera.lookAt(0, 0, 0);
      return true;
    }

    // Pearls, gems & glitter drift with a depth-aware parallax
    const worldScroll = (scrollY / view.h) * 2 * view.halfH;
    const fieldUpdate = (mesh, field, spin) => {
      for (let j = 0; j < field.length; j++) {
        const it = field[j];
        const kz = (CAM_Z - it.z) / CAM_Z;
        const hh = view.halfH * kz * 1.15;
        let y = it.ny * hh + worldScroll * 0.35 * it.speed * 0.6;
        y = ((((y + hh) % (2 * hh)) + 2 * hh) % (2 * hh)) - hh;
        const t = time * PACE;
        dummy.position.set(it.nx * view.halfW * kz * 1.02 + Math.sin(t * 0.3 + it.phase) * 0.1, y, it.z);
        dummy.rotation.set(t * it.rx * spin, t * it.ry * spin, 0);
        dummy.scale.setScalar(view.S * it.size * lift);
        dummy.updateMatrix();
        mesh.setMatrixAt(j, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    pearls.visible = gems.visible = glitter.visible = lift > 0;
    fieldUpdate(pearls, pearlField, 0.3);
    fieldUpdate(gems, gemField, 1);

    glitterUniforms.uPR.value = dpr * lift;
    glitterUniforms.uTime.value = time * 0.7;
    glitterUniforms.uScroll.value = worldScroll;
    glitterUniforms.uSpan.value.set(view.halfW, view.halfH);

    // Camera parallax
    camera.position.x = damp(camera.position.x, ptr.x * 0.4, 1.5, dt);
    camera.position.y = damp(camera.position.y, -ptr.y * 0.24 + velNorm * -0.08, 1.5, dt);
    camera.lookAt(0, 0, 0);
    return true;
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
    if (document.documentElement.classList.contains("preparing")) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!update(dt)) return;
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
