// Toutes les textures sont dessinées par code dans des <canvas> :
// aucune image à télécharger, et chaque finition reste modifiable ici.
import * as THREE from 'three';

/* ---------- Bruit ---------- */

export function createRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GRID = 256;
const lattice = (() => {
  const random = createRandom(1976);
  return Float32Array.from({ length: GRID * GRID }, random);
})();

function noise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = xi & 255;
  const x1 = (xi + 1) & 255;
  const y0 = (yi & 255) * GRID;
  const y1 = ((yi + 1) & 255) * GRID;
  const top = lattice[y0 + x0] * (1 - u) + lattice[y0 + x1] * u;
  const bottom = lattice[y1 + x0] * (1 - u) + lattice[y1 + x1] * u;
  return top * (1 - v) + bottom * v;
}

function fbm(x, y, octaves = 4) {
  let sum = 0;
  let amplitude = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * noise(x, y);
    x = x * 2 + 17.3;
    y = y * 2 + 9.1;
    amplitude *= 0.5;
  }
  return sum;
}

/* ---------- Outils canvas ---------- */

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d')];
}

// Remplit un canvas pixel par pixel ; shade(x, y) renvoie [r, g, b] entre 0 et 255.
function paintPixels(width, height, shade) {
  const [canvas, ctx] = createCanvas(width, height);
  const image = ctx.createImageData(width, height);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const [r, g, b] = shade(x, y);
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function toTexture(canvas, { color = true, repeat = null } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  if (repeat) texture.repeat.set(...repeat);
  return texture;
}

/* ---------- Finitions de la carrosserie ----------
   La tôle est « dépliée » : U suit la profondeur, V fait le tour (côté, dessus, côté).
   Voir unwrapCasing() dans microwave.js. */

const CASING_W = 512;
const CASING_H = 1024;

function walnut() {
  const dark = hexToRgb('#4a2612');
  const mid = hexToRgb('#7c4524');
  const light = hexToRgb('#a8693a');

  const grain = (x, y) => {
    const u = x / CASING_W;
    const v = y / CASING_H;
    const warp = fbm(u * 0.8 + 3, v * 6, 3);
    const ring = 0.5 + 0.5 * Math.sin((v * 30 + warp * 6) * Math.PI * 2);
    const fibre = noise(u * 7, v * 420);
    const pore = noise(u * 26 + 50, v * 480 + 20) > 0.82 ? 1 : 0;
    return { tone: clamp01(0.12 + ring * 0.4 + fibre * 0.34 + (warp - 0.4) * 0.7), pore };
  };

  const map = paintPixels(CASING_W, CASING_H, (x, y) => {
    const { tone, pore } = grain(x, y);
    const [from, to, t] = tone < 0.5 ? [dark, mid, tone * 2] : [mid, light, tone * 2 - 1];
    const shade = 1 - pore * 0.28;
    return from.map((c, i) => (c + (to[i] - c) * t) * shade);
  });

  const relief = paintPixels(CASING_W, CASING_H, (x, y) => {
    const { tone, pore } = grain(x, y);
    const level = 150 + tone * 60 - pore * 120;
    return [level, level, level];
  });

  return { map, relief };
}

function speckledEnamel(base, speck, seed) {
  const [map, ctx] = createCanvas(CASING_W, CASING_H);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, CASING_W, CASING_H);

  const random = createRandom(seed);
  ctx.fillStyle = speck;
  for (let i = 0; i < 2600; i++) {
    const size = 0.5 + random() ** 5 * 3.4;
    ctx.globalAlpha = 0.45 + random() * 0.55;
    ctx.beginPath();
    ctx.ellipse(
      random() * CASING_W, random() * CASING_H,
      size, size * (0.6 + random() * 0.5), random() * Math.PI, 0, Math.PI * 2,
    );
    ctx.fill();
  }

  const relief = paintPixels(CASING_W, CASING_H, (x, y) => {
    const level = 110 + fbm(x / 26, y / 26, 3) * 70;
    return [level, level, level];
  });

  return { map, relief };
}

function brushedSteel(width = CASING_W, height = CASING_H) {
  const streak = (x, y) =>
    noise(x / 120, y * 0.9) * 0.55 + noise(x / 40 + 9, y * 1.9 + 4) * 0.45;

  const map = paintPixels(width, height, (x, y) => {
    const level = 196 + streak(x, y) * 48;
    return [level, level * 0.995, level * 0.975];
  });
  const relief = paintPixels(width, height, (x, y) => {
    const level = 90 + streak(x, y) * 120;
    return [level, level, level];
  });
  return { map, relief };
}

// Le stratifié « boomerang » des cuisines des années 50.
function boomerangLaminate() {
  const [map, ctx] = createCanvas(CASING_W, CASING_H);
  ctx.fillStyle = '#8fd3bd';
  ctx.fillRect(0, 0, CASING_W, CASING_H);

  const random = createRandom(58);
  const inks = ['#fff4dc', '#1c5b4a', '#f2683c', '#f3b63f'];
  const cell = 64;

  const drawBoomerang = (x, y, angle, size, ink) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(size, size);
    ctx.beginPath();
    ctx.moveTo(-20, 9);
    ctx.quadraticCurveTo(-2, -20, 20, 9);
    ctx.quadraticCurveTo(24, 15, 17, 14);
    ctx.quadraticCurveTo(-1, -5, -17, 14);
    ctx.quadraticCurveTo(-24, 15, -20, 9);
    ctx.closePath();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    if (random() > 0.45) ctx.fill();
    else ctx.stroke();
    ctx.restore();
  };

  for (let row = 0; row < CASING_H / cell; row++) {
    for (let col = 0; col < CASING_W / cell; col++) {
      drawBoomerang(
        (col + 0.5 + (random() - 0.5) * 0.45) * cell,
        (row + 0.5 + (random() - 0.5) * 0.45) * cell,
        random() * Math.PI * 2,
        0.75 + random() * 0.4,
        inks[Math.floor(random() * inks.length)],
      );
    }
  }
  return { map, relief: null };
}

export const FINISHES = {
  noyer: {
    label: 'Noyer',
    paint: walnut,
    casing: { roughness: 0.42, metalness: 0, bumpScale: 1.1, clearcoat: 0.35 },
    front: { color: '#f3e6cb', roughness: 0.3, metalness: 0 },
    trim: '#2b1f19',
    knob: '#ef5a24',
  },
  tomate: {
    label: 'Émail tomate',
    paint: () => speckledEnamel('#c92a10', '#fff1d6', 12),
    casing: { roughness: 0.34, metalness: 0, bumpScale: 0.5, clearcoat: 0.45 },
    front: { color: '#fbefd8', roughness: 0.22, metalness: 0 },
    trim: '#2a1512',
    knob: '#f7e3bd',
  },
  inox: {
    label: 'Inox brossé',
    paint: () => brushedSteel(),
    casing: { roughness: 0.34, metalness: 0.68, bumpScale: 0.35, clearcoat: 0 },
    front: { color: '#f2f1ec', roughness: 0.32, metalness: 0.68 },
    trim: '#1d2023',
    knob: '#3a3f44',
  },
  formica: {
    label: 'Formica 1958',
    paint: boomerangLaminate,
    casing: { roughness: 0.28, metalness: 0, bumpScale: 0, clearcoat: 0.6 },
    front: { color: '#fff6e2', roughness: 0.28, metalness: 0 },
    trim: '#14463a',
    knob: '#f3b63f',
  },
};

/* ---------- Autres surfaces ---------- */

export function createTerrazzo() {
  const size = 1024;
  const [canvas, ctx] = createCanvas(size, size);
  ctx.fillStyle = '#f4ecda';
  ctx.fillRect(0, 0, size, size);

  const random = createRandom(7);
  const chips = ['#7fb79f', '#b7dcc6', '#e59468', '#b98d63', '#dccba6', '#fffdf6', '#dccba6'];
  for (let i = 0; i < 1900; i++) {
    const radius = 2 + random() ** 3 * 12;
    const corners = 5 + Math.floor(random() * 3);
    const cx = random() * size;
    const cy = random() * size;
    const turn = random() * Math.PI * 2;
    ctx.fillStyle = chips[Math.floor(random() * chips.length)];
    ctx.beginPath();
    for (let c = 0; c < corners; c++) {
      const angle = turn + (c / corners) * Math.PI * 2;
      const r = radius * (0.62 + random() * 0.5);
      ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
    }
    ctx.closePath();
    ctx.fill();
  }
  return toTexture(canvas);
}

// Grille perforée de la porte : deux trous par motif, en quinconce.
export function createDoorScreen(columns, rows) {
  const [canvas, ctx] = createCanvas(64, 110);
  ctx.fillStyle = '#0e0b0a';
  ctx.fillRect(0, 0, 64, 110);
  ctx.globalCompositeOperation = 'destination-out';
  const holes = [[32, 27.5], [0, 82.5], [64, 82.5]];
  for (const [x, y] of holes) {
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas, { repeat: [columns, rows] });
}

// Aluminium tourné pour la face des boutons.
export function createSpunMetal() {
  const size = 256;
  const canvas = paintPixels(size, size, (x, y) => {
    const dx = x - size / 2;
    const dy = y - size / 2;
    const angle = Math.atan2(dy, dx);
    const radius = Math.hypot(dx, dy);
    const sheen = 0.5 + 0.5 * Math.cos(angle * 2 + 0.6);
    const level = 168 + sheen * 62 + (noise(radius * 1.1, 3) - 0.5) * 34;
    return [level, level, level * 0.98];
  });
  return toTexture(canvas);
}

export function createCheese() {
  const size = 512;
  const random = createRandom(31);
  const base = paintPixels(size, size, (x, y) => {
    const t = fbm(x / 60, y / 60, 4);
    const sauce = fbm(x / 34 + 40, y / 34 + 12, 3) > 0.56;
    return sauce ? [222, 108 + t * 50, 58] : [255, 226 + t * 26, 156 + t * 66];
  });
  const ctx = base.getContext('2d');
  for (let i = 0; i < 70; i++) {
    const radius = 4 + random() * 13;
    const x = random() * size;
    const y = random() * size;
    const blister = ctx.createRadialGradient(x, y, 0, x, y, radius);
    blister.addColorStop(0, 'rgba(176, 96, 32, .6)');
    blister.addColorStop(1, 'rgba(176, 96, 32, 0)');
    ctx.fillStyle = blister;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  return toTexture(base);
}

export function createStripes() {
  const [canvas, ctx] = createCanvas(64, 8);
  ctx.fillStyle = '#fff4e0';
  ctx.fillRect(0, 0, 64, 8);
  ctx.fillStyle = '#d8371f';
  ctx.fillRect(0, 0, 32, 8);
  return toTexture(canvas, { repeat: [12, 1] });
}

export function createPuff() {
  const size = 128;
  const [canvas, ctx] = createCanvas(size, size);
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 255, 255, .55)');
  gradient.addColorStop(0.45, 'rgba(255, 255, 255, .22)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

// Dégradé radial servant à fondre le sol dans le décor.
export function createFloorFade() {
  const size = 512;
  const [canvas, ctx] = createCanvas(size, size);
  const gradient = ctx.createRadialGradient(256, 256, 60, 256, 256, 256);
  gradient.addColorStop(0, '#fff');
  gradient.addColorStop(0.45, '#8a8a8a');
  gradient.addColorStop(1, '#000');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas, { color: false });
}

/* ---------- Façade imprimée ---------- */

const LABEL_FONT = '"Archivo", "Helvetica Neue", Arial, sans-serif';

// layout : positions en unités du modèle, origine en bas à gauche du panneau.
export function createPanelPrint(width, height, layout) {
  const scale = 8;
  const [canvas, ctx] = createCanvas(width * scale, height * scale);
  const ink = '#f6e9cf';
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  if ('fontStretch' in ctx) ctx.fontStretch = 'expanded';

  const text = (value, x, y, size, weight = 600, spacing = 0) => {
    ctx.font = `${weight} ${size}px ${LABEL_FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
    ctx.fillText(value, x + spacing / 2, height - y);
  };

  text('Ondine', layout.centerX, layout.brandY, 12, 800);

  for (const dial of layout.dials) {
    const { y, marks, caption, ticks } = dial;
    const polar = (t, radius) => {
      const angle = THREE.MathUtils.degToRad(-135 + t * 270);
      return [layout.centerX + Math.sin(angle) * radius, y + Math.cos(angle) * radius];
    };
    ctx.lineWidth = 0.7;
    for (let i = 0; i <= ticks; i++) {
      const [x0, y0] = polar(i / ticks, 23.5);
      const [x1, y1] = polar(i / ticks, 26);
      ctx.beginPath();
      ctx.moveTo(x0, height - y0);
      ctx.lineTo(x1, height - y1);
      ctx.stroke();
    }
    for (const [t, label] of marks) {
      const [x, ly] = polar(t, label.length > 2 ? 32.5 : 30.5);
      text(label, x, ly, 5.4, 700);
    }
    text(caption, layout.centerX, y - 26, 4.4, 600, 0.5);
  }
  const texture = toTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

export function createButtonLabel() {
  const [canvas, ctx] = createCanvas(512, 128);
  ctx.fillStyle = '#fff8e8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if ('fontStretch' in ctx) ctx.fontStretch = 'expanded';
  ctx.font = `800 62px ${LABEL_FONT}`;
  ctx.fillText('Départ', 256, 68);
  return toTexture(canvas);
}

/* ---------- Afficheur 7 segments ---------- */

//   a
// f   b
//   g
// e   c
//   d
const SEGMENTS = {
  0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc',
  7: 'abc', 8: 'abcdefg', 9: 'abcdfg', ' ': '', '-': 'g',
  A: 'abcefg', C: 'adef', E: 'adefg', H: 'bcefg', I: 'bc', N: 'ceg', O: 'abcdef',
  P: 'abefg', R: 'eg', S: 'afgcd', T: 'defg', U: 'bcdef',
};

export class SegmentDisplay {
  constructor() {
    [this.canvas, this.ctx] = createCanvas(512, 272);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.last = null;
  }

  // text : 4 caractères ; colon : deux-points allumés ; watts : petite ligne du bas.
  draw(text, colon, watts, powered = true) {
    const key = `${text}|${colon}|${watts}|${powered}`;
    if (key === this.last) return;
    this.last = key;

    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#04130e';
    ctx.fillRect(0, 0, 512, 272);

    const positions = [40, 142, 282, 384];
    [...text.padStart(4).slice(0, 4)].forEach((char, i) => {
      this.#digit(positions[i], 36, 78, 142, powered ? char : ' ');
    });
    this.#dot(256, 84, 9, powered && colon);
    this.#dot(249, 138, 9, powered && colon);

    if (powered) {
      [...watts].forEach((char, i) => this.#digit(322 + i * 32, 206, 22, 40, char, false));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.font = `700 38px ${LABEL_FONT}`;
      ctx.fillStyle = '#7dffc0';
      ctx.fillText('W', 456, 243);
    }
    this.texture.needsUpdate = true;
  }

  #digit(x, y, w, h, char, showGhost = true) {
    const { ctx } = this;
    const lit = SEGMENTS[char.toUpperCase()] ?? '';
    const t = w * 0.2;
    const half = h / 2;
    ctx.setTransform(1, 0, -0.1, 1, x + y * 0.1 + 12, y);

    const horizontal = (cy) => [[t * 0.6, cy], [t * 1.1, cy - t / 2], [w - t * 1.1, cy - t / 2],
      [w - t * 0.6, cy], [w - t * 1.1, cy + t / 2], [t * 1.1, cy + t / 2]];
    const vertical = (cx, y0, y1) => [[cx, y0 + t * 0.1], [cx + t / 2, y0 + t * 0.6],
      [cx + t / 2, y1 - t * 0.6], [cx, y1 - t * 0.1], [cx - t / 2, y1 - t * 0.6], [cx - t / 2, y0 + t * 0.6]];

    const shapes = {
      a: horizontal(t / 2), g: horizontal(half), d: horizontal(h - t / 2),
      f: vertical(t / 2, t / 2, half), b: vertical(w - t / 2, t / 2, half),
      e: vertical(t / 2, half, h - t / 2), c: vertical(w - t / 2, half, h - t / 2),
    };
    for (const [name, points] of Object.entries(shapes)) {
      const isLit = lit.includes(name);
      if (!isLit && !showGhost) continue;
      this.#style(isLit);
      ctx.beginPath();
      points.forEach(([px, py]) => ctx.lineTo(px, py));
      ctx.closePath();
      ctx.fill();
    }
  }

  #dot(x, y, radius, isLit) {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.#style(isLit);
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.ctx.fill();
  }

  #style(isLit) {
    this.ctx.fillStyle = isLit ? '#7dffc0' : 'rgba(125, 255, 192, .06)';
    this.ctx.shadowColor = '#2dff9c';
    this.ctx.shadowBlur = isLit ? 14 : 0;
  }
}
