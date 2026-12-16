/* =====================================================================
 * Angel Nails — Three.js stage for the landing page
 *
 * One fixed, transparent WebGL canvas sits behind the page. As the
 * visitor scrolls, every section with [data-scene] asks the stage for a
 * "formation": ten glossy press-on nails, pearls and glitter glide and
 * turn slowly from one arrangement to the next. Formations can
 * lock onto a DOM element ([data-anchor]) so the 3D always lines up with
 * the responsive layout.
 *
 *   hero   – two arched rows of nails beside the headline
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

// A coordinated gel set for the hero. Keep the vivid swatch designs on scroll.
const NUDE = "#db998b";
const WINE = "#710d29";
const ROSE = "#ca7379";
const CHAMPAGNE = "#efc28f";
const INK = "#111317";
const WHITE = "#f8f7f3";
const COBALT = "#1d4fd8";
const NAVY = "#14213d";
const SKY = "#8fd0f6";
const TEAL = "#0a9aa5";
const EMERALD = "#0c7a56";
const YELLOW = "#f7c815";
const GOLD = "#c9a032";
const SILVER = "#c8ccd3";

// Pattern ids understood by the nail shader (see NAIL_ART below).
const PATTERN = {
  solid: 0,
  french: 1,
  polka: 2,
  stripes: 3,
  check: 4,
  chevron: 5,
  halfmoon: 6,
  colorblock: 7,
  waves: 8,
  plaid: 9,
  marble: 10,
  leopard: 11,
  daisy: 12,
  stars: 13,
  zebra: 14,
  aura: 15,
  glitter: 16,
  grid: 17,
  terrazzo: 18,
  swirl: 19,
  velvet: 20,
};

// `wear` is the design each nail shows in the hero; `paint` is the design
// brushed on, blade by blade, while the swatch fan is pinned.
// Each design is [pattern, colour 1, colour 2, colour 3].
const NAILS = [
  { shape: "round", wear: ["velvet", WINE, ROSE, CHAMPAGNE], paint: ["stripes", NAVY, WHITE] },
  { shape: "oval", wear: ["french", NUDE, WHITE, CHAMPAGNE], paint: ["stars", INK, YELLOW, WHITE] },
  { shape: "round", wear: ["marble", "#f1ccc1", "#ad6160", CHAMPAGNE], paint: ["waves", WHITE, COBALT] },
  { shape: "oval", wear: ["solid", WINE], paint: ["terrazzo", WHITE, INK, EMERALD] },
  { shape: "round", wear: ["velvet", ROSE, NUDE, WHITE], paint: ["grid", SILVER, INK, YELLOW] },
  { shape: "oval", wear: ["solid", WINE], paint: ["colorblock", YELLOW, COBALT, WHITE] },
  { shape: "round", wear: ["marble", "#f1ccc1", "#ad6160", CHAMPAGNE], paint: ["chevron", EMERALD, WHITE] },
  { shape: "oval", wear: ["velvet", WINE, ROSE, CHAMPAGNE], paint: ["plaid", NAVY, TEAL, YELLOW] },
  { shape: "round", wear: ["french", NUDE, WHITE, CHAMPAGNE], paint: ["swirl", SKY, NAVY, WHITE] },
  { shape: "oval", wear: ["solid", WINE], paint: ["glitter", INK, COBALT, WHITE] },
];

const GLITTER_COLORS = [GOLD, COBALT, TEAL, "#8a93a3", NAVY, "#dcb64a", EMERALD];
const GEM_COLORS = ["#3566e0", GOLD, TEAL];

/* ---------------------------------------------------------------
 * Geometry: a curved, lens-profiled press-on nail
 * ------------------------------------------------------------- */

const cuticle = (v) => (v < 0.16 ? Math.sqrt(Math.max(0, 1 - Math.pow(1 - v / 0.16, 2))) : 1);
// Elliptical free edge that starts at `from` (0.71 = a true semicircle for
// the 0.58-wide blank, lower values give a longer oval).
const roundTip = (v, from) => (v < from ? 1 : Math.sqrt(Math.max(0, 1 - Math.pow((v - from) / (1 - from), 2))));

const SHAPES = {
  round: (v) => cuticle(v) * roundTip(v, 0.71),
  oval: (v) => cuticle(v) * roundTip(v, 0.5),
};

function buildNailGeometry(profile, { width = 0.52, thickness = 0.046, curve = 1.43, rows = 64, cols = 48 } = {}) {
  const positions = new Float32Array((rows + 1) * cols * 3);
  const indices = [];
  let o = 0;
  for (let j = 0; j <= rows; j++) {
    // Concentrate rings at the rounded cuticle and free edge.
    const v = 0.5 - 0.5 * Math.cos(Math.PI * j / rows);
    const w = profile(v) * (1 - 0.17 * smoothstep(0.28, 1, v));
    const hw = w * width * 0.5;
    const taper = Math.sqrt(w) * (0.64 + 0.36 * Math.sin(Math.PI * v));
    const arch = -0.24 * (v - 0.41) ** 2;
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

// Procedural nail art. `p` is the flat nail blank: x across (±0.29 at the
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
  // Distance from a band centre for a repeating stripe (continuous, so it
  // anti-aliases cleanly).
  float nailBand(float x, float period) {
    return abs(fract(x / period) - 0.5);
  }
  float nailFlower(vec2 d, float size) {
    float a = atan(d.y, d.x);
    float r = length(d);
    return 1.0 - nailAA(size * (0.5 + 0.5 * abs(cos(a * 3.0))), r);
  }

  vec3 nailArt(int id, vec3 c1, vec3 c2, vec3 c3, vec2 p, vec3 surfaceNormal) {
    vec3 col = c1;
    float u = p.x / 0.23;
    if (id == 1) {
      // French tip with a fine accent line under the smile
      float line = 0.60 + 0.23 * (1.0 - u * u);
      float tip = nailAA(line, p.y);
      float accent = nailAA(line - 0.012, p.y) * (1.0 - tip);
      col = mix(mix(c1, c3, accent), c2, tip);
    } else if (id == 2) {
      // Polka dots
      vec2 g = p / 0.12;
      g.x += 0.5 * mod(floor(g.y), 2.0);
      col = mix(c2, c1, nailAA(0.24, length(fract(g) - 0.5)));
    } else if (id == 3) {
      // Diagonal stripes
      col = mix(c1, c2, nailAA(0.25, nailBand(p.x * 0.8 + p.y * 0.6, 0.12)));
    } else if (id == 4) {
      // Checkerboard
      vec2 g = p / 0.115 * 3.14159;
      col = mix(c1, c2, nailAA(0.0, sin(g.x) * sin(g.y)));
    } else if (id == 5) {
      // Chevron
      col = mix(c1, c2, nailAA(0.25, nailBand(p.y + abs(p.x) * 1.1, 0.14)));
    } else if (id == 6) {
      // Half-moon with an outline
      float d = length(vec2(p.x, (p.y - 0.02) * 1.1));
      float moon = 1.0 - nailAA(0.22, d);
      float ring = (1.0 - nailAA(0.26, d)) * (1.0 - moon);
      float tipLine = 1.0 - nailAA(0.018, abs(p.y - 0.9 - 0.05 * u * u));
      col = mix(mix(mix(c1, c3, ring), c2, moon), c2, tipLine);
    } else if (id == 7) {
      // Diagonal colour block split by a fine line
      float e = p.y - 0.5 - p.x * 0.9;
      col = mix(mix(c1, c2, nailAA(0.0, e)), c3, 1.0 - nailAA(0.02, abs(e)));
    } else if (id == 8) {
      // Waves
      float y = p.y + 0.035 * sin(p.x * 26.0 + p.y * 3.0);
      col = mix(c1, c2, 1.0 - nailAA(0.13, nailBand(y, 0.1)));
    } else if (id == 9) {
      // Plaid: wide bands plus fine over-check lines
      float bx = 1.0 - nailAA(0.14, nailBand(p.x, 0.2));
      float by = 1.0 - nailAA(0.14, nailBand(p.y, 0.2));
      col = mix(c1, c2, 0.6 * bx);
      col = mix(col, c2, 0.6 * by);
      float lx = 1.0 - nailAA(0.018, nailBand(p.x + 0.1, 0.2));
      float ly = 1.0 - nailAA(0.018, nailBand(p.y + 0.1, 0.2));
      col = mix(col, c3, max(lx, ly));
    } else if (id == 10) {
      // Marble: soft grey haze, bold dark veins and a gold thread
      float cloud = smoothstep(0.42, 0.8, nailFbm(p * 3.0 + 9.0));
      col = mix(c1, mix(c1, c2, 0.2), cloud);
      float v1 = abs(sin((p.x * 3.0 + p.y * 5.0 + nailFbm(p * vec2(4.0, 2.6)) * 4.0) * 2.0));
      col = mix(col, c2, 0.8 * (1.0 - smoothstep(0.0, 0.18 + fwidth(v1), v1)));
      float v2 = abs(sin(-p.x * 4.0 + p.y * 3.0 + nailFbm(p * vec2(3.6, 2.2) + 3.3) * 5.0));
      col = mix(col, c3, 1.0 - smoothstep(0.0, 0.08 + fwidth(v2), v2));
    } else if (id == 11) {
      // Leopard rosettes
      vec2 g = p / 0.17;
      vec2 cell = floor(g);
      vec2 d = fract(g) - 0.5 - (vec2(nailHash(cell), nailHash(cell + 17.0)) - 0.5) * 0.2;
      float a = atan(d.y, d.x);
      float r = length(d) * (1.0 + 0.2 * sin(a * 3.0 + nailHash(cell + 3.0) * 6.28));
      float inner = 1.0 - nailAA(0.15, r);
      float outer = (1.0 - nailAA(0.31, r)) * (1.0 - inner);
      float gaps = nailAA(0.12, abs(fract(a / 6.2832 * 2.0 + nailHash(cell + 5.0)) - 0.5));
      col = mix(mix(c1, c2, outer * gaps), c3, inner);
    } else if (id == 12) {
      // Daisies
      float petals = max(nailFlower(p - vec2(0.02, 0.5), 0.2),
                     max(nailFlower(p - vec2(-0.2, 0.12), 0.11), nailFlower(p - vec2(0.2, 0.88), 0.1)));
      float hearts = max(1.0 - nailAA(0.055, length(p - vec2(0.02, 0.5))),
                     max(1.0 - nailAA(0.03, length(p - vec2(-0.2, 0.12))), 1.0 - nailAA(0.028, length(p - vec2(0.2, 0.88)))));
      col = mix(mix(c1, c2, petals), c3, hearts);
    } else if (id == 13) {
      // Scattered stars with sparkle dots
      vec2 g = p / 0.16;
      vec2 cell = floor(g);
      float h = nailHash(cell);
      vec2 d = fract(g) - 0.5 - (vec2(nailHash(cell + 1.3), nailHash(cell + 7.1)) - 0.5) * 0.36;
      float a = atan(d.y, d.x) + h * 6.28;
      float shape = 0.42 + 0.58 * pow(abs(cos(a * 2.5)), 5.0);
      float star = (1.0 - nailAA((0.22 + 0.14 * h) * shape, length(d))) * step(0.35, h);
      float spark = (1.0 - nailAA(0.05, length(d))) * (1.0 - step(0.35, h));
      col = mix(mix(c1, c3, spark), c2, star);
    } else if (id == 14) {
      // Zebra
      float n = nailFbm(p * vec2(3.0, 2.0));
      float y = p.y + p.x * 0.5 + n * 0.35 + 0.025 * sin(p.x * 24.0 + p.y * 6.0);
      float width = 0.12 + 0.17 * nailNoise(p * vec2(6.0, 4.0));
      col = mix(c1, c2, 1.0 - nailAA(width, nailBand(y, 0.15)));
    } else if (id == 15) {
      // Aura glow
      float r = length((p - vec2(0.0, 0.5)) * vec2(1.6, 1.0));
      col = mix(c3, c2, smoothstep(0.02, 0.22, r));
      col = mix(col, c1, smoothstep(0.18, 0.44, r));
    } else if (id == 16) {
      // Ombre with glitter thickening towards the tip
      col = mix(c1, c2, smoothstep(0.1, 0.95, p.y));
      vec2 g = p / 0.03;
      vec2 cell = floor(g);
      float h = nailHash(cell);
      vec2 d = fract(g) - 0.5 - (vec2(nailHash(cell + 3.7), nailHash(cell + 8.1)) - 0.5) * 0.5;
      float size = 0.1 + 0.2 * nailHash(cell + 1.9);
      float fleck = step(1.0 - 0.7 * smoothstep(0.25, 1.0, p.y), h) * (1.0 - nailAA(size, length(d)));
      col = mix(col, c3, fleck);
    } else if (id == 17) {
      // Grid with a few colour-filled panes
      vec2 g = p / 0.14;
      float fill = step(0.82, nailHash(floor(g) + 2.0));
      float lines = 1.0 - nailAA(0.07, min(abs(fract(g.x + 0.5) - 0.5), abs(fract(g.y + 0.5) - 0.5)));
      col = mix(mix(c1, c3, fill), c2, lines);
    } else if (id == 18) {
      // Terrazzo chips
      vec2 g = p / 0.12;
      vec2 cell = floor(g);
      float h = nailHash(cell);
      vec2 d = fract(g) - 0.5 - (vec2(nailHash(cell + 4.1), nailHash(cell + 9.7)) - 0.5) * 0.2;
      float a = h * 6.28;
      d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d;
      float r = max(abs(d.x) * 1.35, abs(d.y)) + 0.05 * sin(atan(d.y, d.x) * 3.0 + h * 9.0);
      float chip = (1.0 - nailAA(0.17 + 0.12 * nailHash(cell + 2.2), r)) * step(0.18, h);
      col = mix(c1, h > 0.6 ? c3 : c2, chip);
    } else if (id == 19) {
      // Swirl: a bold spiral with a fine inner thread
      vec2 d = p - vec2(0.04, 0.55);
      float s = length(d) * 9.0 - atan(d.y, d.x) / 6.2832;
      col = mix(c1, c2, 1.0 - nailAA(0.12, abs(fract(s) - 0.5)));
      col = mix(col, c3, 1.0 - nailAA(0.035, abs(fract(s + 0.5) - 0.5)));
    } else if (id == 20) {
      // Magnetic pigment catches a narrow band of light as the nail turns.
      vec3 eye = normalize(vViewPosition);
      float tilt = dot(normalize(surfaceNormal), eye);
      float d = p.y - 0.38 + 0.72 * p.x - (1.0 - tilt) * 1.4;
      float grain = nailHash(floor(p * 175.0));
      float band = exp(-32.0 * d * d);
      col = mix(c1, c2, band * (0.34 + 0.50 * grain));
      col += c3 * band * pow(grain, 12.0) * 0.45;
    }
    return col;
  }
`;

const NAIL_FINISH = {
  gloss: { roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.035, iridescence: 0.08 },
  matte: { roughness: 0.62, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.5, iridescence: 0 },
  chrome: { roughness: 0.16, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 0.3 },
};

function makeNailMaterial(def, uniforms) {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    ...(NAIL_FINISH[def.finish] || NAIL_FINISH.gloss),
    iridescenceIOR: 1.4,
    iridescenceThicknessMinimum: 160,
    iridescenceThicknessMaximum: 520,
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
        ${NAIL_ART}`
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        float nailV = vNailP.y;
        vec3 artA = nailArt(int(uPatA + 0.5), uA1, uA2, uA3, vNailP, vNormal);
        vec3 artB = nailArt(int(uPatB + 0.5), uB1, uB2, uB3, vNailP, vNormal);
        float paintMask = 1.0 - smoothstep(uPaint - 0.05, uPaint + 0.05, nailV);
        // Deeper pigment through the apex, milky at the thin cuticle.
        float edge = smoothstep(0.0, 0.16, nailV);
        vec3 lacquer = mix(artA, artB, paintMask);
        diffuseColor.rgb = mix(vec3(0.76, 0.41, 0.36), lacquer, 0.83 + 0.17 * edge);
        diffuseColor.rgb *= 0.96 + 0.08 * nailNoise(vNailP * vec2(64.0, 7.0));
        float wetEdge = 1.0 - smoothstep(0.0, 0.035, abs(nailV - uPaint));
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
  panel(1.4, 10, -6, 2, 8, 0xfffafa, 12);
  panel(0.5, 7, -7.6, 2, 8, 0xffffff, 6);
  panel(5, 8, 7, 4, 3, 0xffe8de, 2.4);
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

  const keyLight = new THREE.DirectionalLight(0xfff8f4, 1.55);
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
        vec2 d = local * vec2(4.6, 2.38);
        float a = exp(-dot(d, d));
        gl_FragColor = vec4(0.25, 0.09, 0.11, strength * (0.22 * a + 0.23 * a * a));
      }`,
  });
  const geometries = {};
  const nails = NAILS.map((def, i) => {
    const geometry = geometries[def.shape] || (geometries[def.shape] = buildNailGeometry(SHAPES[def.shape]));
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
    };
    const mesh = new THREE.Mesh(geometry, makeNailMaterial(def, uniforms));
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

  // A single pearl that rivets the swatch fan and sits at the heart of the bloom.
  const heart = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), pearls.material.clone());
  heart.visible = false;
  scene.add(heart);

  const gemField = makeField(compact ? 6 : 11, "gem");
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
  // Sapphire, gold and teal crystals to match the nail palette.
  const gemColor = new THREE.Color();
  gemField.forEach((_, j) => gems.setColorAt(j, gemColor.set(GEM_COLORS[j % GEM_COLORS.length])));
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

  const FORMATIONS = {
    hero: {
      anchor: "hero",
      center(o, c) {
        const A = c.anchor;
        o.pos.set(A ? A.x : view.halfW * 0.45, A ? A.y : 0, 0);
        o.r = A ? Math.min(A.w, A.h) * 0.42 : view.S * 0.4;
        o.heart = 0;
      },
      nail(i, o, c, n) {
        // Two arched rows, with individually sized thumbs and little fingers.
        const col = i % 5 - 2;
        const row = i < 5 ? 1 : -1;
        const r = c.center.r;
        const wave = Math.sin(c.time * 0.8 + n.seed.d * TAU);
        o.pos.set(
          c.center.pos.x + r * (col * 0.435 - row * 0.065),
          c.center.pos.y + r * (row * 0.41 - 0.055 * col * col + 0.12 + wave * 0.024),
          r * (0.09 * wave - 0.04 * col * col)
        );
        euler.set(-0.18 + wave * 0.1, col * 0.16 + Math.sin(c.time + i) * 0.22 + c.ptr.x * 0.22, -col * 0.19 - 0.09);
        o.q.setFromEuler(euler);
        o.s = r * (0.72 - 0.04 * Math.abs(col) - 0.026 * col * row) / view.L;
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
        const blade = Math.min(A.h * 0.6, A.w * (view.portrait ? 0.5 : 0.47));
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
        o.flat = 0.35;
        o.sx = 0.62;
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
          c.center.pos.x + ca * r + axisY.x * len * 0.5,
          c.center.pos.y + sa * r + axisY.y * len * 0.5,
          c.center.pos.z + axisY.z * len * 0.5
        );
        o.s = scale;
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
  const localOf = (i, c) => clamp((c - sections[i].top) / sections[i].height);

  const prepareContext = (ctx, index) => {
    const section = sections[index];
    const formation = FORMATIONS[section.name] || FORMATIONS.rest;
    ctx.time = time * PACE;
    ctx.p = localOf(index, centerS);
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

    if (--measureCountdown <= 0) {
      measureSections();
      measureCountdown = 60;
    }

    // Scroll, velocity, pointer
    const scrollY = window.scrollY;
    const center = scrollY + window.innerHeight * 0.5;
    // Low damping = the stage glides after the page instead of snapping to it.
    centerS = damp(centerS, center, 2.2, dt);
    pinS = damp(pinS, pinProgress(state.pinEl), 2.5, dt);
    const vel = (scrollY - lastScroll) / Math.max(dt, 1e-3);
    lastScroll = scrollY;
    velS = damp(velS, vel, 3, dt);
    ptr.x = damp(ptr.x, ptr.tx, 3, dt);
    ptr.y = damp(ptr.y, ptr.ty, 3, dt);
    const velNorm = clamp(velS / 2400, -1, 1);

    // Which two formations are we between?
    const k = sectionAt(centerS);
    const t = k + localOf(k, centerS);
    const u = t - 0.5;
    const base = Math.floor(u);
    const w = smoothstep(0.06, 0.94, u - base);
    const ia = clamp(base, 0, sections.length - 1);
    const ib = clamp(base + 1, 0, sections.length - 1);
    const fa = prepareContext(ctxA, ia);
    const fb = prepareContext(ctxB, ib);

    // Pearl heart (fan rivet / flower centre)
    const hw = easeInOutCubic(w);
    heart.position.lerpVectors(ctxA.center.pos, ctxB.center.pos, hw);
    const heartSize = lerp(ctxA.center.heart, ctxB.center.heart, hw);
    heart.scale.setScalar(Math.max(1e-4, heartSize));
    heart.visible = heartSize > 1e-3;
    heart.rotation.y += dt * 0.2;

    // Swatch painting progress while the fan is pinned
    const paintQ = clamp((pinS - 0.2) / 0.6);

    const lift = smoothstep(0, 0.48, scrollY / view.h);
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

      nail.mesh.position.copy(outPos);
      nail.mesh.quaternion.copy(outQ);
      const size = view.L * scale;
      nail.mesh.scale.set(size * narrow, size, size * flat);
      nail.mesh.visible = size > 1e-4;
      nail.shadow.visible = lift < 1 && nail.mesh.visible;
      if (nail.shadow.visible) {
        nail.shadow.position.set(outPos.x + size * 0.05, outPos.y - size * 0.12, outPos.z - size * 0.36);
        nail.shadow.rotation.z = nail.mesh.rotation.z;
        nail.shadow.scale.setScalar(size);
      }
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
