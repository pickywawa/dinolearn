import * as THREE from 'three';
import type { DinoModel } from './model';
import { MODEL_SCALE } from './model';

/**
 * ESSAI (pas encore branché dans le jeu) : les objets du vestiaire refaits en
 * 3D par le code, directement aux mesures de ce dino, à la place de ceux de
 * `items.glb` (modélisés sur l'ancien dino puis recalés).
 *
 * Chaque objet est construit dans son propre repère (son point d'attache à
 * l'origine), puis posé sur le dino dans sa pose de référence (bras en croix,
 * 2,05 de haut, X vers la gauche du dino, Y en haut, Z vers l'avant) et
 * accroché à un os : il suit toutes les animations. Les objets tenus sont
 * calés dans la paume, les doigts refermés dessus, et le poignet se tourne
 * pour les garder droits.
 */

export type GearBone = 'head' | 'neck_01' | 'spine_03' | 'pelvis' | 'root' | 'hand';

export interface GearFit {
  bone: GearBone;
  /** Où va l'origine de l'objet (pose de référence, unités du dino). Objet tenu : décalage depuis la paume. */
  at: [number, number, number];
  /** Rotation (radians, ordre YXZ). */
  rot?: [number, number, number];
  scale?: number;
  /** Objet tenu : de combien il penche vers l'extérieur (radians). */
  lean?: number;
}

// ------------------------------------------------------------------ matières et textures

interface Look {
  map?: THREE.Texture;
  rough?: number;
  metal?: number;
  coat?: number;
  side?: THREE.Side;
  opacity?: number;
  emissive?: string;
  flat?: boolean;
  /** Sans contour (verres, reflets). */
  noLine?: boolean;
}

/** Matière « jouet » du jeu : un peu vernie, avec un contour de la couleur de l'objet en plus foncé. */
function toy(color: string, look: Look = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color, map: look.map, roughness: look.rough ?? 0.5, metalness: look.metal ?? 0,
    clearcoat: look.coat ?? 0.3, clearcoatRoughness: 0.3, side: look.side ?? THREE.FrontSide,
    transparent: look.opacity !== undefined, opacity: look.opacity ?? 1, flatShading: !!look.flat,
  });
  if (look.emissive) { m.emissive.set(look.emissive); m.emissiveIntensity = 0.5; }
  const dark = new THREE.Color(color).multiplyScalar(0.45);
  m.userData.outlineParameters = look.noLine ? { visible: false } : { thickness: 0.004, color: dark.toArray(), alpha: 1, visible: true };
  return m;
}

const gold = (rough = 0.28) => toy('#ffc531', { metal: 0.85, rough, coat: 0.6 });

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

function texture(w: number, h: number, draw: Draw, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...repeat);
  }
  return tex;
}

/** Hasard reproductible : les textures sont les mêmes à chaque fois. */
function rng(seed: number) {
  let n = seed;
  return () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
}

/** Grain de tissu ou de feutre : de petits points clairs et sombres sur un fond uni. */
const cloth = (base: string, strength = 0.1, seed = 3): Draw => (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  const r = rng(seed);
  for (let i = 0; i < w * h * 0.12; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${strength * r()})` : `rgba(0,0,0,${strength * r()})`;
    g.fillRect(r() * w, r() * h, 1.5, 1.5);
  }
};

const dotted = (base: string, dot: string, step = 32, radius = 6): Draw => (g, w, h) => {
  cloth(base, 0.06)(g, w, h);
  g.fillStyle = dot;
  for (let y = 0, row = 0; y < h + step; y += step / 2, row++) {
    for (let x = row % 2 ? step / 2 : 0; x < w + step; x += step) { g.beginPath(); g.arc(x, y, radius, 0, 7); g.fill(); }
  }
};

/** Bandes verticales (répétées autour d'un cylindre ou d'un anneau). */
const striped = (colors: string[]): Draw => (g, w, h) => {
  colors.forEach((c, i) => { g.fillStyle = c; g.fillRect((i / colors.length) * w, 0, w / colors.length + 1, h); });
};

function starPath(g: CanvasRenderingContext2D, x: number, y: number, r: number, turn = 0) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2 + turn;
    const k = i % 2 ? 0.45 : 1;
    g.lineTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k);
  }
  g.closePath();
}

// ------------------------------------------------------------------ formes

type V3 = [number, number, number];

function put<T extends THREE.Object3D>(o: T, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1) {
  o.position.set(...at);
  o.rotation.set(...rot, 'YXZ');
  if (typeof scale === 'number') o.scale.setScalar(scale); else o.scale.set(...scale);
  return o;
}

const SPHERE = new THREE.SphereGeometry(1, 32, 20);
const DOME = new THREE.SphereGeometry(1, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2);
/** Boule dont les pôles sont sur l'axe X : la texture va de la base (−X) au bout (+X). Pétales, plumes, feuilles. */
const BLADE = new THREE.SphereGeometry(1, 20, 16).rotateZ(-Math.PI / 2);
const GEM = new THREE.IcosahedronGeometry(1, 0);

const ball = (r: number, material: THREE.Material, at: V3 = [0, 0, 0], stretch: V3 = [1, 1, 1], rot: V3 = [0, 0, 0]) =>
  put(new THREE.Mesh(SPHERE, material), at, rot, [r * stretch[0], r * stretch[1], r * stretch[2]]);

const dome = (r: number, material: THREE.Material, at: V3 = [0, 0, 0], stretch: V3 = [1, 1, 1]) =>
  put(new THREE.Mesh(DOME, material), at, [0, 0, 0], [r * stretch[0], r * stretch[1], r * stretch[2]]);

/** Pétale, plume ou feuille : part de `at` dans la direction `angle` (dans le plan XY), longueur `len`. */
function blade(len: number, width: number, thick: number, material: THREE.Material, at: V3, angle: number) {
  const m = new THREE.Mesh(BLADE, material);
  m.scale.set(len / 2, width / 2, thick / 2);
  m.position.set(at[0] + Math.cos(angle) * len / 2, at[1] + Math.sin(angle) * len / 2, at[2]);
  m.rotation.z = angle;
  return m;
}

const cyl = (rTop: number, rBottom: number, h: number, material: THREE.Material, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], sides = 32) =>
  put(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, sides), material), at, rot);

const torus = (R: number, r: number, material: THREE.Material, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], arc = Math.PI * 2) =>
  put(new THREE.Mesh(new THREE.TorusGeometry(R, r, 12, 48, arc), material), at, rot);

/** Baguette entre deux points. */
function rod(a: V3, b: V3, r: number, material: THREE.Material) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, from.distanceTo(to), 10), material);
  m.position.copy(from).lerp(to, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  return m;
}

/** Étoile à cinq branches, bombée, face vers +Z. */
function star(r: number, material: THREE.Material, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], depth = 0.3) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const k = i % 2 ? 0.5 : 1;
    if (i === 0) shape.moveTo(Math.cos(a) * k, Math.sin(a) * k); else shape.lineTo(Math.cos(a) * k, Math.sin(a) * k);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 3 });
  geo.translate(0, 0, -depth / 2);
  return put(new THREE.Mesh(geo, material), at, rot, r);
}

const group = (...parts: THREE.Object3D[]) => new THREE.Group().add(...parts);

// ------------------------------------------------------------------ tête

function topHat() {
  const felt = toy('#ffffff', { map: texture(128, 128, cloth('#30303c', 0.16)), rough: 0.85, coat: 0.05 });
  const satin = toy('#e23b2e', { rough: 0.25, coat: 0.7 });
  return group(
    cyl(0.25, 0.25, 0.024, felt, [0, 0.012, 0], [0, 0, 0], 40),
    torus(0.25, 0.014, felt, [0, 0.014, 0], [Math.PI / 2, 0, 0]),
    cyl(0.172, 0.15, 0.3, felt, [0, 0.175, 0]),
    cyl(0.156, 0.153, 0.065, satin, [0, 0.062, 0]),
    put(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.014), gold()), [0, 0.062, 0.153]),
    put(new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.03, 0.02), satin), [0, 0.062, 0.154]),
  );
}

function billedCap() {
  // Six quartiers cousus, avec la piqûre blanche.
  const panels = texture(384, 128, (g, w, h) => {
    cloth('#3d7be0', 0.1)(g, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 2; g.setLineDash([6, 5]);
    for (let i = 0; i < 6; i++) { const x = ((i + 0.5) / 6) * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  });
  const dark = toy('#ffffff', { map: texture(128, 128, cloth('#2a56b0', 0.1)), rough: 0.7 });
  const bill = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.024, 32, 1, false, -Math.PI / 2, Math.PI), dark);
  return group(
    dome(0.225, toy('#ffffff', { map: panels, rough: 0.7 }), [0, 0, 0], [1, 0.82, 1]),
    put(bill, [0, 0.014, 0.13], [0.14, 0, 0], [1, 1, 1.2]),
    torus(0.226, 0.012, dark, [0, 0.008, 0], [Math.PI / 2, 0, 0]),
    ball(0.028, dark, [0, 0.184, 0], [1, 0.6, 1]),
    cyl(0.062, 0.062, 0.012, toy('#ffffff', { rough: 0.6 }), [0, 0.092, 0.198], [Math.PI / 2 - 0.47, 0, 0]),
    star(0.036, toy('#ffc531', { rough: 0.4 }), [0, 0.094, 0.206], [-0.47, 0, 0], 0.1),
  );
}

function crown() {
  const metal = gold();
  // Le bandeau ciselé.
  const band = texture(256, 64, (g, w, h) => {
    g.fillStyle = '#ffc531'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e09a12'; g.fillRect(0, 0, w, 7); g.fillRect(0, h - 7, w, 7);
    g.strokeStyle = '#d88f0c'; g.lineWidth = 3;
    for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, h - 12); g.lineTo(x + 16, 12); g.lineTo(x + 32, h - 12); g.stroke(); }
  }, [3, 1]);
  const jewels = ['#e63946', '#2f7de1', '#2fbf71', '#e63946', '#a35be0'];
  const parts: THREE.Object3D[] = [
    cyl(0.178, 0.162, 0.1, toy('#ffffff', { map: band, metal: 0.85, rough: 0.3, coat: 0.6 }), [0, 0.05, 0]),
    torus(0.164, 0.012, metal, [0, 0.004, 0], [Math.PI / 2, 0, 0]),
    // Le coussin de velours qu'on voit au fond.
    dome(0.15, toy('#ffffff', { map: texture(64, 64, cloth('#a8203a', 0.2)), rough: 0.95, coat: 0 }), [0, 0.06, 0], [1, 0.55, 1]),
  ];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    parts.push(put(new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.15, 4), metal), [x * 0.158, 0.165, z * 0.158], [0, a + Math.PI / 4, 0]));
    parts.push(ball(0.024, toy('#fff6e0', { rough: 0.2, coat: 1 }), [x * 0.158, 0.25, z * 0.158]));
    parts.push(put(new THREE.Mesh(GEM, toy(jewels[i], { rough: 0.08, coat: 1, flat: true })), [x * 0.176, 0.052, z * 0.176], [0, a, 0], 0.03));
  }
  return group(...parts);
}

function strawHat() {
  // Paille tressée : des rangs concentriques, coupés de brins.
  const weave: Draw = (g, w, h) => {
    g.fillStyle = '#f0d184'; g.fillRect(0, 0, w, h);
    for (let r = w * 0.72; r > 0; r -= 9) {
      g.strokeStyle = (r / 9) % 2 < 1 ? '#d9b257' : '#f7e2a4'; g.lineWidth = 4;
      g.beginPath(); g.arc(w / 2, h / 2, r, 0, 7); g.stroke();
    }
    g.strokeStyle = 'rgba(150,110,40,0.35)'; g.lineWidth = 1.5;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + Math.cos(a) * w, h / 2 + Math.sin(a) * w); g.stroke();
    }
  };
  const rows: Draw = (g, w, h) => {
    for (let y = 0; y < h; y += 8) { g.fillStyle = (y / 8) % 2 ? '#d9b257' : '#f4dc98'; g.fillRect(0, y, w, 8); }
    g.strokeStyle = 'rgba(150,110,40,0.35)'; g.lineWidth = 1.5;
    for (let x = 0; x < w; x += 10) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 4, h); g.stroke(); }
  };
  const straw = toy('#ffffff', { map: texture(256, 256, weave), rough: 0.9, coat: 0, side: THREE.DoubleSide });
  const crownMat = toy('#ffffff', { map: texture(128, 64, rows, [4, 1]), rough: 0.9, coat: 0 });
  const ribbon = toy('#ffffff', { map: texture(128, 32, dotted('#ff6f9f', '#ffffff', 16, 3), [6, 1]), rough: 0.5 });
  const pink = toy('#ff6f9f', { rough: 0.5 });
  // Le bord ondule un peu.
  const brim = new THREE.CircleGeometry(0.47, 64, 0, Math.PI * 2);
  const pos = brim.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const r = Math.hypot(x, y) / 0.47;
    pos.setZ(i, -0.05 * r * r + 0.018 * Math.sin(Math.atan2(y, x) * 5) * r * r);
  }
  brim.computeVertexNormals();
  return group(
    put(new THREE.Mesh(brim, straw), [0, 0.05, 0], [-Math.PI / 2, 0, 0]),
    dome(0.215, crownMat, [0, 0.03, 0], [1, 0.82, 1]),
    cyl(0.214, 0.22, 0.055, ribbon, [0, 0.062, 0]),
    blade(0.13, 0.09, 0.03, pink, [0.2, 0.065, 0.06], 0.5),
    blade(0.13, 0.09, 0.03, pink, [0.2, 0.065, 0.06], -0.9),
    ball(0.028, toy('#e0507f', { rough: 0.5 }), [0.215, 0.065, 0.06]),
  );
}

function graduationCap() {
  const fabric = toy('#ffffff', { map: texture(128, 128, cloth('#2d3354', 0.14)), rough: 0.8, coat: 0.05 });
  const metal = gold();
  // Le plateau, bien à plat ; le gland pend à un coin.
  const board = put(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.026, 0.5), fabric), [0, 0.124, 0]);
  const tassel = texture(32, 64, (g, w, h) => {
    g.fillStyle = '#ffc531'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d88f0c'; g.lineWidth = 2;
    for (let x = 2; x < w; x += 5) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  }, [3, 1]);
  return group(
    cyl(0.175, 0.186, 0.11, fabric, [0, 0.055, 0]),
    torus(0.186, 0.01, toy('#1f2440', { rough: 0.8 }), [0, 0.006, 0], [Math.PI / 2, 0, 0]),
    board,
    ball(0.03, metal, [0, 0.138, 0], [1, 0.6, 1]),
    rod([0, 0.136, 0], [0.24, 0.134, 0.24], 0.008, metal),
    rod([0.24, 0.134, 0.24], [0.252, 0.03, 0.252], 0.008, metal),
    ball(0.02, metal, [0.252, 0.03, 0.252]),
    cyl(0.014, 0.034, 0.1, toy('#ffffff', { map: tassel, rough: 0.6 }), [0.252, -0.03, 0.252]),
  );
}

function helmet() {
  const red = toy('#e2382c', { rough: 0.18, coat: 1 });
  const shell = texture(256, 128, (g, w, h) => {
    g.fillStyle = '#e2382c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd23f'; g.fillRect(0, h * 0.74, w, h * 0.1);
    g.fillStyle = '#ffffff'; g.fillRect(0, h * 0.78, w, h * 0.02);
  });
  const brim = put(new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.33, 0.04, 40), red), [0, 0.016, -0.045], [0, 0, 0], [1, 1, 1.28]);
  // L'écusson : un bouclier doré avec son étoile.
  const badge = group(
    put(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.02, 5), gold()), [0, 0, 0], [Math.PI / 2, 0, 0]),
    star(0.03, toy('#e2382c', { rough: 0.3 }), [0, 0.005, 0.012], [0, 0, 0], 0.08),
  );
  return group(
    dome(0.255, toy('#ffffff', { map: shell, rough: 0.18, coat: 1 }), [0, 0.02, 0], [1, 0.96, 1.06]),
    brim,
    torus(0.268, 0.03, toy('#b8261c', { rough: 0.2, coat: 1 }), [0, 0.02, 0], [0, Math.PI / 2, 0], Math.PI),
    put(badge, [0, 0.13, 0.243], [-0.5, 0, 0]),
  );
}

function headphone() {
  const shell = toy('#e2382c', { rough: 0.2, coat: 1 });
  const foam = toy('#ffffff', { map: texture(64, 64, cloth('#2b2b36', 0.25)), rough: 0.95, coat: 0 });
  // Sur chaque coque : une note de musique.
  const note = texture(128, 128, (g, w, h) => {
    g.fillStyle = '#ffd23f'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#b8261c';
    g.beginPath(); g.ellipse(w * 0.4, h * 0.68, 15, 11, -0.4, 0, 7); g.fill();
    g.fillRect(w * 0.5, h * 0.24, 7, h * 0.44);
    g.beginPath(); g.moveTo(w * 0.5, h * 0.24); g.quadraticCurveTo(w * 0.78, h * 0.3, w * 0.7, h * 0.5); g.quadraticCurveTo(w * 0.7, h * 0.36, w * 0.5, h * 0.38); g.fill();
  });
  const arch = put(new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.03, 12, 48, Math.PI), shell), [0, 0, 0], [0, 0, 0], [1, 1.28, 1]);
  const parts: THREE.Object3D[] = [arch];
  for (const s of [-1, 1]) {
    parts.push(
      cyl(0.13, 0.13, 0.07, shell, [s * 0.535, 0, 0], [0, 0, Math.PI / 2]),
      put(new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.04, 10, 28), foam), [s * 0.488, 0, 0], [0, Math.PI / 2, 0]),
      put(new THREE.Mesh(new THREE.CircleGeometry(0.085, 28), toy('#ffffff', { map: note, rough: 0.3 })), [s * 0.572, 0, 0], [0, s * Math.PI / 2, 0]),
      cyl(0.02, 0.02, 0.1, shell, [s * 0.527, 0.15, 0]),
    );
  }
  return group(...parts);
}

function hibiscus() {
  // Un pétale : rose vif au cœur, plus clair au bord, avec ses nervures.
  const petal = texture(64, 128, (g, w, h) => {
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, '#c2185b'); grad.addColorStop(0.35, '#ff3d7f'); grad.addColorStop(1, '#ff9cc0');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(160,20,70,0.45)'; g.lineWidth = 1.5;
    for (let x = 4; x < w; x += 8) { g.beginPath(); g.moveTo(x, h); g.lineTo(x, h * 0.2); g.stroke(); }
  });
  const mat = toy('#ffffff', { map: petal, rough: 0.6, coat: 0.1 });
  const parts: THREE.Object3D[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const p = blade(0.17, 0.15, 0.03, mat, [0, 0, 0], a);
    p.position.z = 0.012;
    parts.push(p);
  }
  parts.push(cyl(0.012, 0.016, 0.1, toy('#ffd23f', { rough: 0.5 }), [0, 0, 0.06], [Math.PI / 2, 0, 0], 10));
  for (let i = 0; i < 5; i++) parts.push(ball(0.014, toy('#ff9d00', { rough: 0.5 }), [Math.cos(i * 1.257) * 0.02, Math.sin(i * 1.257) * 0.02, 0.1 + (i % 2) * 0.012]));
  parts.push(blade(0.14, 0.08, 0.02, toy('#3f9a3a', { rough: 0.6 }), [0, 0, -0.012], -2.2));
  return group(...parts);
}

// ------------------------------------------------------------------ yeux

/** Écart des yeux, et angle des verres (les yeux regardent un peu vers les côtés). */
const EYE_X = 0.25;
const EYE_YAW = 0.42;

/** Un verre : sa teinte, plus un reflet en biais. */
const lensTexture = (top: string, bottom: string) => texture(128, 128, (g, w, h) => {
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, top); grad.addColorStop(1, bottom);
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath(); g.moveTo(w * 0.2, h * 0.5); g.lineTo(w * 0.5, h * 0.14); g.lineTo(w * 0.62, h * 0.14); g.lineTo(w * 0.32, h * 0.5); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath(); g.moveTo(w * 0.4, h * 0.56); g.lineTo(w * 0.7, h * 0.2); g.lineTo(w * 0.75, h * 0.2); g.lineTo(w * 0.45, h * 0.56); g.fill();
});

function spectacles(rim: THREE.Material, lens: THREE.Material, r: number, tube: number) {
  const parts: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.add(new THREE.Mesh(new THREE.TorusGeometry(r, tube, 12, 40), rim));
    eye.add(put(new THREE.Mesh(new THREE.CircleGeometry(r, 40), lens), [0, 0, -0.004]));
    parts.push(put(eye, [s * EYE_X, 0, 0], [0, s * EYE_YAW, 0]));
    // La branche file vers l'arrière, le long de la joue.
    parts.push(rod([s * (EYE_X + r * 0.95), 0.02, -0.04], [s * 0.52, 0.04, -0.36], tube * 0.9, rim));
    parts.push(ball(tube * 1.5, rim, [s * (EYE_X + r * 0.95), 0.02, -0.04]));
  }
  // Le pont passe au-dessus de la corne du nez.
  parts.push(put(new THREE.Mesh(new THREE.TorusGeometry(0.07, tube, 10, 20, Math.PI), rim), [0, 0.05, 0.035], [0, 0, 0], [1.25, 0.8, 1]));
  return group(...parts);
}

function glasses() {
  // Monture en écaille.
  const shell = texture(128, 32, (g, w, h) => {
    g.fillStyle = '#8a4b1f'; g.fillRect(0, 0, w, h);
    const r = rng(5);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(40,18,6,0.7)' : 'rgba(235,160,60,0.7)';
      g.beginPath(); g.ellipse(r() * w, r() * h, 4 + r() * 9, 3 + r() * 5, r() * 3, 0, 7); g.fill();
    }
  }, [3, 1]);
  return spectacles(
    toy('#ffffff', { map: shell, rough: 0.25, coat: 1 }),
    toy('#ffffff', { map: lensTexture('#e6f5ff', '#bfe3ff'), rough: 0.05, opacity: 0.38, noLine: true }), 0.15, 0.02,
  );
}

const sunglasses = () => spectacles(
  toy('#16181d', { rough: 0.2, coat: 1 }),
  toy('#ffffff', { map: lensTexture('#10131a', '#3a2a5c'), rough: 0.05, metal: 0.3, coat: 1, noLine: true }), 0.155, 0.022,
);

function goggles() {
  const g = spectacles(
    toy('#ff8a1f', { rough: 0.25, coat: 1 }),
    toy('#ffffff', { map: lensTexture('#8be9ff', '#2aa9d8'), rough: 0.05, opacity: 0.62, noLine: true }), 0.155, 0.034,
  );
  // La jupe en caoutchouc, derrière la monture.
  for (const s of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.19, 0.06, 32, 1, true), toy('#2b2b36', { rough: 0.8, coat: 0, side: THREE.DoubleSide }));
    g.add(put(group(put(skirt, [0, 0, -0.035], [Math.PI / 2, 0, 0])), [s * EYE_X, 0, 0], [0, s * EYE_YAW, 0]));
  }
  return g;
}

// ------------------------------------------------------------------ cou, taille

function bowTie() {
  const dots = toy('#ffffff', { map: texture(128, 128, dotted('#e2382c', '#ffffff', 26, 4.5), [1.5, 1]), rough: 0.55 });
  const wing = (s: number) => put(new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 24), dots), [s * 0.1, 0, 0], [0, 0, s * Math.PI / 2], [1, 1, 0.42]);
  return group(wing(-1), wing(1), ball(0.044, toy('#b8261c', { rough: 0.5 }), [0, 0, 0.012], [0.9, 1.15, 0.8]));
}

function medal() {
  const tricolor = texture(64, 32, striped(['#2f6fd6', '#2f6fd6', '#ffffff', '#e2382c', '#e2382c']));
  const strapMat = toy('#ffffff', { map: tricolor, rough: 0.6 });
  const strap = (s: number) => {
    const from = new THREE.Vector3(s * 0.2, 0.3, -0.17), to = new THREE.Vector3(0, 0.08, 0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, from.distanceTo(to), 0.012), strapMat);
    m.position.copy(from).lerp(to, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
    return m;
  };
  // Le disque frappé : un liseré, une étoile en relief et le chiffre 1.
  const face = texture(128, 128, (g, w, h) => {
    g.fillStyle = '#ffc531'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d88f0c'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, h / 2, w * 0.4, 0, 7); g.stroke();
    g.fillStyle = '#fff1b8'; starPath(g, w / 2, h / 2, w * 0.3); g.fill();
    g.fillStyle = '#d88f0c'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('1', w / 2, h / 2 + 3);
  });
  return group(
    strap(-1), strap(1),
    cyl(0.1, 0.1, 0.03, gold(), [0, 0, 0], [Math.PI / 2, 0, 0]),
    torus(0.1, 0.016, gold(0.35)),
    put(new THREE.Mesh(new THREE.CircleGeometry(0.09, 32), toy('#ffffff', { map: face, metal: 0.7, rough: 0.3, coat: 0.6 })), [0, 0, 0.0165]),
    put(new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.008, 8, 16), gold()), [0, 0.105, 0]),
  );
}

function beads() {
  // Perles de bois veiné et perles turquoise, plus un gros pendentif.
  const grain = texture(64, 64, (g, w, h) => {
    g.fillStyle = '#c98a3c'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(110,60,15,0.55)'; g.lineWidth = 2;
    for (let y = 3; y < h; y += 7) { g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y - 4, w * 0.6, y + 4, w, y); g.stroke(); }
  });
  const wood = toy('#ffffff', { map: grain, rough: 0.35, coat: 0.8 });
  const sea = toy('#2fb8b0', { rough: 0.12, coat: 1 });
  const parts: THREE.Object3D[] = [];
  const n = 20;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    parts.push(ball(i % 2 ? 0.03 : 0.04, i % 2 ? sea : wood, [Math.sin(a) * 0.3, 0, Math.cos(a) * 0.27]));
  }
  parts.push(put(new THREE.Mesh(GEM, toy('#e63946', { rough: 0.08, coat: 1, flat: true })), [0, -0.07, 0.3], [0, 0, 0], [0.05, 0.065, 0.04]));
  parts.push(ball(0.02, gold(), [0, -0.015, 0.29]));
  return group(...parts);
}

function swimRing() {
  const stripes = texture(256, 64, (g, w, h) => {
    striped(['#e2382c', '#ffffff'])(g, w, h);
    // Un reflet tout le long du dessus.
    g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(0, h * 0.2, w, h * 0.07);
  }, [6, 1]);
  const ring = put(new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.125, 20, 64), toy('#ffffff', { map: stripes, rough: 0.15, coat: 1 })), [0, 0, 0], [Math.PI / 2, 0, 0]);
  return group(
    ring,
    // La valve.
    cyl(0.018, 0.022, 0.04, toy('#f5f5f5', { rough: 0.4 }), [0.36, 0.115, 0.2], [0, 0, -0.3], 12),
    ball(0.02, toy('#f5f5f5', { rough: 0.4 }), [0.366, 0.136, 0.2], [1, 0.5, 1]),
  );
}

// ------------------------------------------------------------------ dos

/**
 * Une cape : un tissu qui part des épaules, s'évase et ondule vers le bas.
 * Origine : la nuque. `paint` dessine tout le dos de la cape (ourlet, motif).
 */
function cape(paint: Draw, lining: string, clasp: string) {
  const surface = (u: number, v: number) => new THREE.Vector3(
    u * (0.25 + 0.2 * v),
    -0.56 * v,
    -(0.1 + 0.17 * v ** 0.8) + 0.2 * u * u * (1 - v) ** 2 + 0.03 * Math.sin(u * 8) * v,
  );
  const nu = 28, nv = 18;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    pos.push(...surface((i / nu) * 2 - 1, j / nv).toArray());
    uv.push(1 - i / nu, 1 - j / nv);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const outside = new THREE.Mesh(geo, toy('#ffffff', { map: texture(512, 512, paint), rough: 0.55, coat: 0.25 }));
  const inside = new THREE.Mesh(geo, toy(lining, { rough: 0.35, coat: 0.6, side: THREE.BackSide, noLine: true }));
  // Le col fait le tour du cou et se ferme devant par une broche.
  const collar = put(new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.036, 12, 40), toy(lining, { rough: 0.4 })), [0, -0.02, 0.1], [Math.PI / 2 + 0.25, 0, 0]);
  return group(outside, inside, collar,
    put(new THREE.Mesh(GEM, toy(clasp, { rough: 0.08, coat: 1, flat: true })), [0, -0.085, 0.34], [0, 0, 0], 0.045),
    torus(0.05, 0.012, gold(), [0, -0.085, 0.333]));
}

/** L'ourlet doré, sur les côtés et en bas. */
function hem(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#ffc531'; g.fillRect(0, h - 30, w, 30); g.fillRect(0, 0, 20, h); g.fillRect(w - 20, 0, 20, h);
  g.fillStyle = '#d88f0c'; g.fillRect(20, h - 34, w - 40, 4); g.fillRect(20, 0, 3, h - 30); g.fillRect(w - 23, 0, 3, h - 30);
}

const capeRed = () => cape((g, w, h) => {
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#f0483a'); grad.addColorStop(1, '#c4241f');
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  hem(g, w, h);
  // L'emblème du super-héros : un éclair dans un écusson.
  const [cx, cy] = [w / 2, h * 0.52];
  g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(cx, cy, 104, 0, 7); g.fill();
  g.strokeStyle = '#ffffff'; g.lineWidth = 10; g.beginPath(); g.arc(cx, cy, 104, 0, 7); g.stroke();
  g.fillStyle = '#e2382c';
  g.beginPath(); g.moveTo(cx + 22, cy - 80); g.lineTo(cx - 44, cy + 10); g.lineTo(cx - 4, cy + 10); g.lineTo(cx - 24, cy + 82);
  g.lineTo(cx + 46, cy - 14); g.lineTo(cx + 6, cy - 14); g.closePath(); g.fill();
}, '#ffc531', '#2f7de1');

const capeBlue = () => cape((g, w, h) => {
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#2a2f8f'); grad.addColorStop(1, '#6a3fc0');
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  hem(g, w, h);
  // Le ciel du magicien : une lune et des étoiles.
  g.fillStyle = '#ffe27a';
  g.beginPath(); g.arc(w * 0.5, h * 0.36, 64, 0, 7); g.fill();
  g.fillStyle = '#3a3aa0'; g.beginPath(); g.arc(w * 0.5 + 26, h * 0.36 - 14, 54, 0, 7); g.fill();
  const r = rng(9);
  g.fillStyle = '#ffe27a';
  for (let i = 0; i < 22; i++) {
    const [x, y] = [30 + r() * (w - 60), 20 + r() * (h - 80)];
    if (Math.hypot(x - w * 0.5, y - h * 0.36) < 90) continue;
    starPath(g, x, y, 9 + r() * 20, r()); g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(r() * w, r() * (h - 40), 1.5 + r() * 1.5, 0, 7); g.fill(); }
}, '#b04fd8', '#ffd23f');

function wings() {
  // Une plume : blanche, le bout bleuté, avec sa tige.
  const feather = texture(64, 128, (g, w, h) => {
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.6, '#f3f8ff'); grad.addColorStop(1, '#bcd6ff');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(120,150,210,0.5)'; g.lineWidth = 1.2;
    for (let y = 8; y < h; y += 9) for (const x of [w * 0.25, w * 0.75]) { g.beginPath(); g.moveTo(x - 12, y + 6); g.lineTo(x, y); g.lineTo(x + 12, y + 6); g.stroke(); }
    g.strokeStyle = 'rgba(150,170,220,0.9)'; g.lineWidth = 2;
    for (const x of [w * 0.25, w * 0.75]) { g.beginPath(); g.moveTo(x, h); g.lineTo(x, 8); g.stroke(); }
  });
  const mat = toy('#ffffff', { map: feather, rough: 0.6, coat: 0.15 });
  const down = toy('#ffffff', { rough: 0.8, coat: 0 });
  const parts: THREE.Object3D[] = [];
  // Les deux ailes sont le miroir exact l'une de l'autre, à plat dans le dos.
  for (const s of [-1, 1]) {
    const dir = (angle: number) => (s > 0 ? angle : Math.PI - angle);
    const root: V3 = [s * 0.07, 0, 0];
    // Les grandes plumes, en éventail du haut vers le bas.
    [[0.75, 0.42], [0.42, 0.46], [0.1, 0.44], [-0.22, 0.38], [-0.55, 0.3], [-0.9, 0.22]].forEach(([angle, len], i) => {
      parts.push(blade(len, len * 0.3, 0.035, mat, [root[0], root[1], -0.012 * i], dir(angle)));
    });
    // Les petites plumes de couverture, par-dessus.
    [[0.6, 0.22], [0.2, 0.24], [-0.2, 0.22], [-0.6, 0.17]].forEach(([angle, len], i) => {
      parts.push(blade(len, len * 0.42, 0.04, mat, [root[0], root[1], 0.02 - 0.004 * i], dir(angle)));
    });
    parts.push(ball(0.075, down, [s * 0.1, 0.01, 0.02], [1.2, 1, 0.6]));
  }
  return group(...parts);
}

// ------------------------------------------------------------------ main, sol

/** Rayon des manches : assez gros pour remplir la main du dino. */
const GRIP = 0.022;

function balloon() {
  const skin = texture(256, 128, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ff6b78'); grad.addColorStop(1, '#e02a44');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 6; i++) { starPath(g, (i + 0.5) * (w / 6), h * (i % 2 ? 0.42 : 0.6), 10); g.fill(); }
  });
  const red = toy('#e02a44', { rough: 0.1, coat: 1 });
  const cord = toy('#ffffff', { rough: 0.8, coat: 0 });
  return group(
    // La ficelle fait un tour dans le poing, puis monte.
    cyl(GRIP * 0.6, GRIP * 0.6, 0.14, cord, [0, 0, 0], [0, 0, 0], 10),
    rod([0, 0.07, 0], [0.03, 1.12, 0], 0.007, cord),
    ball(0.22, toy('#ffffff', { map: skin, rough: 0.1, coat: 1 }), [0.04, 1.36, 0], [1, 1.16, 1]),
    put(new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.055, 12), red), [0.032, 1.108, 0]),
    torus(0.022, 0.008, red, [0.032, 1.085, 0], [Math.PI / 2, 0, 0]),
    ball(0.05, toy('#ffffff', { rough: 0.05, opacity: 0.6, noLine: true }), [-0.05, 1.46, 0.16], [1, 1.6, 0.35]),
  );
}

function wand() {
  // Le manche : une spirale blanche sur du violet.
  const spiral = texture(64, 128, (g, w, h) => {
    g.fillStyle = '#4a2f8f'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffffff'; g.lineWidth = 9;
    for (let y = -h; y < h * 2; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 32); g.stroke(); }
  }, [1, 3]);
  const glow = toy('#ffd23f', { rough: 0.2, coat: 1, emissive: '#ffb000' });
  return group(
    cyl(GRIP, GRIP, 0.5, toy('#ffffff', { map: spiral, rough: 0.3, coat: 0.8 }), [0, 0.13, 0], [0, 0, 0], 16),
    ball(GRIP * 1.25, gold(), [0, -0.12, 0]),
    ball(GRIP * 1.25, gold(), [0, 0.38, 0]),
    star(0.1, glow, [0, 0.49, 0], [0, 0, 0], 0.3),
    // Quelques étincelles autour de l'étoile.
    ...([[0.13, 0.6, 0.02, 0.022], [-0.14, 0.52, 0.03, 0.016], [0.1, 0.38, 0.03, 0.014]] as number[][])
      .map(([x, y, z, r]) => star(r, glow, [x, y, z], [0, 0, 0.4], 0.3)),
  );
}

function lollipop() {
  // La spirale arc-en-ciel du bonbon.
  const swirl = texture(256, 256, (g, s) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
    const colors = ['#ff4f8b', '#ffd23f', '#3fc3ff', '#7be07a'];
    colors.forEach((c, k) => {
      g.strokeStyle = c; g.lineWidth = 15; g.lineCap = 'round';
      g.beginPath();
      for (let a = 0; a < Math.PI * 5; a += 0.08) {
        const r = (a / (Math.PI * 5)) * s * 0.52;
        const t = a + (k / colors.length) * Math.PI * 2;
        g.lineTo(s / 2 + Math.cos(t) * r, s / 2 + Math.sin(t) * r);
      }
      g.stroke();
    });
  });
  const candy = toy('#ffffff', { map: swirl, rough: 0.08, coat: 1 });
  const face = (z: number, turn: number) => put(new THREE.Mesh(new THREE.CircleGeometry(0.125, 40), candy), [0, 0.36, z], [0, turn, 0]);
  return group(
    cyl(GRIP * 0.8, GRIP * 0.8, 0.44, toy('#ffffff', { rough: 0.5 }), [0, 0.08, 0], [0, 0, 0], 14),
    cyl(0.125, 0.125, 0.045, toy('#ff4f8b', { rough: 0.08, coat: 1 }), [0, 0.36, 0], [Math.PI / 2, 0, 0], 40),
    torus(0.125, 0.0225, toy('#ff4f8b', { rough: 0.08, coat: 1 }), [0, 0.36, 0]),
    face(0.023, 0), face(-0.023, Math.PI),
    // Le petit nœud sous le bonbon.
    blade(0.08, 0.05, 0.02, toy('#3fc3ff', { rough: 0.4 }), [0, 0.215, 0.02], 0.4),
    blade(0.08, 0.05, 0.02, toy('#3fc3ff', { rough: 0.4 }), [0, 0.215, 0.02], Math.PI - 0.4),
  );
}

function sunflower() {
  const petal = texture(32, 64, (g, w, h) => {
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, '#f08a00'); grad.addColorStop(0.5, '#ffc41f'); grad.addColorStop(1, '#ffe45c');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(200,110,0,0.4)'; g.lineWidth = 1;
    for (let x = 3; x < w; x += 6) { g.beginPath(); g.moveTo(x, h); g.lineTo(x, 6); g.stroke(); }
  });
  // Le cœur : les graines en spirale.
  const seeds = texture(128, 128, (g, s) => {
    g.fillStyle = '#5a3516'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) {
      const r = Math.sqrt(i / 260) * s * 0.5, a = i * 2.39996;
      g.fillStyle = i < 60 ? '#8a6a1f' : i % 2 ? '#3a2009' : '#7a4a20';
      g.beginPath(); g.arc(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, 2.6, 0, 7); g.fill();
    }
  });
  const leafTex = texture(32, 64, (g, w, h) => {
    g.fillStyle = '#4aa63f'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2f7a2a'; g.lineWidth = 1.5;
    for (let y = 6; y < h; y += 8) for (const x of [w * 0.25, w * 0.75]) { g.beginPath(); g.moveTo(x - 7, y - 5); g.lineTo(x, y); g.lineTo(x + 7, y - 5); g.stroke(); }
  });
  const yellow = toy('#ffffff', { map: petal, rough: 0.6, coat: 0.1 });
  const green = toy('#4aa63f', { rough: 0.6 });
  const leaf = toy('#ffffff', { map: leafTex, rough: 0.6 });
  const head: V3 = [0, 0.44, 0.02];
  const parts: THREE.Object3D[] = [
    cyl(GRIP * 0.85, GRIP, 0.56, green, [0, 0.13, 0], [0, 0, 0], 14),
    blade(0.17, 0.09, 0.02, leaf, [0.015, 0.2, 0], 0.6),
    blade(0.14, 0.08, 0.02, leaf, [-0.015, 0.27, 0], Math.PI - 0.5),
    ball(0.085, green, [head[0], head[1], head[2] - 0.022], [1, 1, 0.3]),
    ball(0.085, toy('#5a3516', { rough: 0.9, coat: 0 }), head, [1, 1, 0.32]),
    put(new THREE.Mesh(new THREE.CircleGeometry(0.083, 32), toy('#ffffff', { map: seeds, rough: 0.9, coat: 0, noLine: true })), [head[0], head[1], head[2] + 0.0275]),
  ];
  // Deux rangs de pétales décalés.
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    parts.push(blade(0.2, 0.075, 0.02, yellow, [head[0], head[1], head[2] - 0.004], a));
    parts.push(blade(0.17, 0.065, 0.02, yellow, [head[0], head[1], head[2] + 0.008], a + Math.PI / 14));
  }
  return group(...parts);
}

function teddy() {
  const fur = (base: string) => toy('#ffffff', { map: texture(128, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const r = rng(4);
    // Des poils : de petits traits clairs et foncés.
    for (let i = 0; i < 900; i++) {
      g.strokeStyle = r() < 0.5 ? 'rgba(255,225,170,0.25)' : 'rgba(70,35,10,0.25)'; g.lineWidth = 1;
      const [x, y] = [r() * w, r() * h];
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + r() * 3 - 1.5, y + 4 + r() * 3); g.stroke();
    }
  }, [2, 2]), rough: 0.95, coat: 0 });
  const brown = fur('#b5793f'), pale = fur('#e9c690');
  const black = toy('#2b1d14', { rough: 0.15, coat: 1 });
  const red = toy('#e2382c', { rough: 0.5 });
  const parts: THREE.Object3D[] = [
    ball(0.125, brown, [0, 0.13, 0], [1, 1.05, 0.9]),
    ball(0.078, pale, [0, 0.12, 0.072], [1, 1.1, 0.6]),
    ball(0.105, brown, [0, 0.315, 0.01]),
    ball(0.05, pale, [0, 0.288, 0.09], [1, 0.8, 0.8]),
    ball(0.018, black, [0, 0.305, 0.132], [1.2, 0.9, 0.8]),
    // Le nœud rouge autour du cou.
    put(new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.07, 16), red), [-0.038, 0.225, 0.095], [0, 0, -Math.PI / 2], [1, 1, 0.5]),
    put(new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.07, 16), red), [0.038, 0.225, 0.095], [0, 0, Math.PI / 2], [1, 1, 0.5]),
    ball(0.018, toy('#b8261c', { rough: 0.5 }), [0, 0.225, 0.1]),
  ];
  for (const s of [-1, 1]) {
    parts.push(
      ball(0.044, brown, [s * 0.082, 0.4, 0], [1, 1, 0.6]), ball(0.026, pale, [s * 0.082, 0.4, 0.017], [1, 1, 0.5]),
      ball(0.015, black, [s * 0.04, 0.34, 0.096]),
      ball(0.006, toy('#ffffff', { rough: 0.1, noLine: true }), [s * 0.04 + 0.005, 0.346, 0.109]),
      ball(0.05, brown, [s * 0.137, 0.17, 0.04], [0.8, 1.4, 0.8], [0, 0, s * 0.6]),
      ball(0.056, brown, [s * 0.086, 0.046, 0.1], [0.9, 0.8, 1.4]), ball(0.032, pale, [s * 0.086, 0.046, 0.166], [1, 1, 0.4]),
    );
  }
  return group(...parts);
}

// ------------------------------------------------------------------ catalogue

export const GEAR: Record<string, () => THREE.Group> = {
  'top-hat': topHat, 'billed-cap': billedCap, crown, 'womans-hat': strawHat, 'graduation-cap': graduationCap,
  'rescue-workers-helmet': helmet, headphone, hibiscus,
  glasses, sunglasses, goggles,
  ribbon: bowTie, 'swim-ring': swimRing, 'sports-medal': medal, 'prayer-beads': beads,
  'cape-red': capeRed, 'cape-blue': capeBlue, wing: wings,
  balloon, 'magic-wand': wand, lollipop, sunflower, 'teddy-bear': teddy,
};

/**
 * Où chaque objet se pose sur le dino (pose de référence). Repères utiles :
 * le dessus du crâne est à y ≈ 1,7 entre les deux cornes du front (x = ±0,3),
 * devant la collerette (qui monte à y = 2) ; les yeux à y ≈ 1,27, z ≈ 0,43 ;
 * le cou à y ≈ 0,88 ; le ventre à y ≈ 0,5.
 */
export const GEAR_FIT: Record<string, GearFit> = {
  'top-hat': { bone: 'head', at: [0, 1.69, 0.14], rot: [0.12, 0, 0] },
  'billed-cap': { bone: 'head', at: [0, 1.62, 0.14], rot: [0.1, 0, 0] },
  crown: { bone: 'head', at: [0, 1.69, 0.14], rot: [0.12, 0, 0] },
  // Le chapeau de paille, plus petit, avancé sur le front et penché vers l'avant : son bord ne touche pas la collerette.
  'womans-hat': { bone: 'head', at: [0, 1.7, 0.2], rot: [0.42, 0, 0], scale: 0.74 },
  'graduation-cap': { bone: 'head', at: [0, 1.69, 0.14], rot: [0.12, 0, 0] },
  'rescue-workers-helmet': { bone: 'head', at: [0, 1.62, 0.12], rot: [0.05, 0, 0] },
  headphone: { bone: 'head', at: [0, 1.28, 0.06] },
  hibiscus: { bone: 'head', at: [0.4, 1.52, 0.3], rot: [-0.2, 0.5, 0] },
  glasses: { bone: 'head', at: [0, 1.265, 0.43] },
  sunglasses: { bone: 'head', at: [0, 1.265, 0.43] },
  goggles: { bone: 'head', at: [0, 1.265, 0.44] },
  ribbon: { bone: 'spine_03', at: [0, 0.87, 0.27], scale: 1.2 },
  'sports-medal': { bone: 'spine_03', at: [0, 0.64, 0.4], rot: [-0.15, 0, 0] },
  'prayer-beads': { bone: 'spine_03', at: [0, 0.83, 0.03], rot: [0.35, 0, 0] },
  'swim-ring': { bone: 'pelvis', at: [0, 0.5, 0.02] },
  'cape-red': { bone: 'spine_03', at: [0, 0.93, -0.08] },
  'cape-blue': { bone: 'spine_03', at: [0, 0.93, -0.08] },
  // Les ailes : à plat au milieu du dos, sous la collerette.
  wing: { bone: 'spine_03', at: [0, 0.76, -0.25] },
  // Objets tenus : l'origine est au milieu du poing ; `lean` les penche vers l'extérieur.
  balloon: { bone: 'hand', at: [0, 0, 0], lean: 0.3 },
  'magic-wand': { bone: 'hand', at: [0, 0, 0], lean: 0.3 },
  lollipop: { bone: 'hand', at: [0, 0, 0], lean: 0.22 },
  sunflower: { bone: 'hand', at: [0, 0, 0], lean: 0.2 },
  'teddy-bear': { bone: 'root', at: [-0.62, 0, 0.12], rot: [0, 0.35, 0], scale: 1.15 },
};

// ------------------------------------------------------------------ la main qui tient

/**
 * La main gauche du dino dans sa pose de référence (bras en croix) : les
 * doigts pointent vers +X, la paume regarde vers le bas, l'index est devant.
 * Les doigts sont trop courts pour faire le tour d'un manche : il traverse donc
 * le poing en son milieu, le long de Z, et ressort au-dessus et en dessous.
 */
export const PALM: V3 = [0.635, 0.79, -0.01];
/** Repère de l'objet tenu dans cette pose : son haut vers l'index (+Z), sa face vers le bout des doigts (+X). */
const HELD_BASIS = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
/** Les doigts se referment : os → angle (radians) autour de l'axe qui les ramène vers la paume. */
export const CURL: [string, number][] = [
  ['index_01_l', 1.15], ['index_02_l', 1.2], ['middle_01_l', 1.15], ['middle_02_l', 1.2],
  ['ring_01_l', 1.15], ['ring_02_l', 1.2], ['pinky_01_l', 1.15], ['pinky_02_l', 1.2],
];
export const THUMB: [string, number][] = [['thumb_01_l', 0.75], ['thumb_02_l', 0.7]];

interface Bind { q: THREE.Quaternion; parentQInv: THREE.Quaternion }

/** Les objets portés par un dino. Même usage que `Accessories` : `dress(ids)` puis `update()` à chaque image. */
export class Gear {
  private worn = new Map<string, THREE.Object3D>();
  private held = new Map<string, { node: THREE.Object3D; lean: number }>();
  private boneInverse = new Map<string, THREE.Matrix4>();
  /** Orientation de chaque os dans la pose de référence (repère du modèle). */
  private bind = new Map<string, Bind>();
  /** Ce que valaient la main et les doigts avant qu'on les pose (pour les rendre). */
  private before = new Map<string, THREE.Quaternion>();
  private written = new Map<string, THREE.Quaternion>();

  constructor(private model: DinoModel) {
    const world = new Map<string, THREE.Quaternion>();
    model.root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh || this.boneInverse.size) return;
      mesh.skeleton.bones.forEach((b, i) => {
        this.boneInverse.set(b.name, mesh.skeleton.boneInverses[i]);
        const q = new THREE.Quaternion();
        mesh.skeleton.boneInverses[i].clone().invert().decompose(new THREE.Vector3(), q, new THREE.Vector3());
        world.set(b.name, q);
      });
    });
    for (const [name, q] of world) {
      const parent = model.bones[name]?.parent;
      const pq = (parent && world.get(parent.name)) ?? new THREE.Quaternion();
      this.bind.set(name, { q, parentQInv: pq.clone().invert() });
    }
  }

  dress(ids: readonly string[]) {
    for (const [id, node] of this.worn) {
      if (ids.includes(id)) continue;
      node.removeFromParent();
      this.worn.delete(id);
      this.held.delete(id);
    }
    if (!this.held.size) this.release();
    for (const id of ids) {
      const fit = GEAR_FIT[id];
      if (this.worn.has(id) || !fit || !GEAR[id]) continue;
      const item = GEAR[id]();
      item.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
      const node = new THREE.Group().add(put(item, fit.at, fit.rot ?? [0, 0, 0], fit.scale ?? 1));
      node.userData.itemId = id;
      this.worn.set(id, node);
      if (fit.bone === 'root') {
        node.scale.setScalar(1 / MODEL_SCALE);
        this.model.root.add(node);
        continue;
      }
      const boneName = fit.bone === 'hand' ? 'hand_l' : fit.bone;
      const inverse = this.boneInverse.get(boneName);
      const bone = this.model.bones[boneName];
      if (!inverse || !bone) continue;
      // Pose de référence (unités du dino) → repère de l'os.
      const m = new THREE.Matrix4().multiplyMatrices(inverse, new THREE.Matrix4().makeScale(1 / MODEL_SCALE, 1 / MODEL_SCALE, 1 / MODEL_SCALE));
      if (fit.bone === 'hand') {
        // Calé dans la paume, le manche le long des doigts repliés.
        m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...PALM), HELD_BASIS, new THREE.Vector3(1, 1, 1)));
        this.held.set(id, { node, lean: fit.lean ?? 0.25 });
      }
      m.decompose(node.position, node.quaternion, node.scale);
      bone.add(node);
    }
    this.update();
  }

  /** Pose un os : `turn` (repère du modèle, pose de référence) par-dessus son orientation de référence. */
  private setBone(name: string, turn: THREE.Quaternion) {
    const bone = this.model.bones[name];
    const bind = this.bind.get(name);
    if (!bone || !bind) return;
    if (!this.before.has(name)) this.before.set(name, bone.quaternion.clone());
    bone.quaternion.copy(bind.parentQInv).multiply(turn).multiply(bind.q);
  }

  /** L'objet porté sous ce rayon (le plus en avant). */
  hit(ray: THREE.Raycaster): string | undefined {
    const visible = [...this.worn.values()].filter((n) => n.visible);
    for (const h of ray.intersectObjects(visible, true)) {
      let o: THREE.Object3D | null = h.object;
      while (o && !o.userData.itemId) o = o.parent;
      if (o) return o.userData.itemId as string;
    }
    return undefined;
  }

  /** Centre d'un objet porté (repère du monde 3D). */
  center(id: string) {
    const node = this.worn.get(id);
    return node ? new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3()) : undefined;
  }

  setHidden(id: string, hidden: boolean) {
    const node = this.worn.get(id);
    if (node) node.visible = !hidden;
  }

  /** Jauge de croissance, dessinée sur le ventre par le shader de la peau (null = masquée). */
  setBellyFill(fill: number | null) {
    this.model.skin.uFill.value = fill === null ? -1 : THREE.MathUtils.clamp(fill, 0, 1);
  }

  /** Plus rien en main : la main et les doigts reprennent leur pose. */
  private release() {
    for (const [name, q] of this.before) this.model.bones[name]?.quaternion.copy(q);
    this.before.clear();
    this.written.clear();
  }

  /**
   * À appeler après la pose du squelette, avant le rendu. Tant qu'un objet est
   * tenu : les doigts et le pouce se referment sur le manche, et le poignet se
   * tourne pour que l'objet reste droit (un peu penché vers l'extérieur), sa
   * face vers l'avant du dino, quelle que soit l'animation du bras.
   */
  update() {
    const held = [...this.held.values()][0];
    const hand = this.model.bones.hand_l;
    const pivot = this.model.root.parent;
    if (!held || !hand || !pivot) return;

    // Les doigts : repliés vers la paume (autour de −Z dans la pose de référence).
    const axis = new THREE.Vector3(0, 0, -1);
    for (const [name, angle] of CURL) this.setBone(name, new THREE.Quaternion().setFromAxisAngle(axis, angle));
    // Le pouce passe sous le manche, de l'autre côté.
    const thumbAxis = new THREE.Vector3(0.75, 0, -0.66).normalize();
    for (const [name, angle] of THUMB) this.setBone(name, new THREE.Quaternion().setFromAxisAngle(thumbAxis, angle));

    // Le poignet. Si l'animation n'a pas réécrit la main depuis la dernière image, on repart de sa vraie valeur.
    const last = this.written.get('hand_l');
    if (last && hand.quaternion.equals(last)) hand.quaternion.copy(this.before.get('hand_l')!);
    else this.before.set('hand_l', hand.quaternion.clone());
    pivot.updateMatrixWorld(true);
    const handQ = hand.getWorldQuaternion(new THREE.Quaternion());
    const parentQ = hand.parent!.getWorldQuaternion(new THREE.Quaternion());
    const pivotQ = pivot.getWorldQuaternion(new THREE.Quaternion());
    const bindQ = this.bind.get('hand_l')!.q;
    // Orientation de l'objet maintenant, et celle qu'on veut : droit dans le repère du dino, penché vers l'extérieur.
    const now = handQ.clone().multiply(bindQ.clone().invert()).multiply(HELD_BASIS);
    const want = pivotQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.35, -held.lean, 'YXZ')));
    const fix = want.multiply(now.invert());
    hand.quaternion.copy(parentQ.invert()).multiply(fix).multiply(handQ);
    this.written.set('hand_l', hand.quaternion.clone());
    hand.updateMatrixWorld(true);
  }
}
