import * as THREE from 'three';
import { backOut, cubicOut, Timeline } from './prop';

/**
 * L'œuf de la naissance, en 3D, fabriqué par le code (pas de fichier) : une
 * coquille épaisse déjà découpée en éclats (cellules de Voronoï). Tant qu'ils
 * sont joints on ne voit rien ; les fissures sont dessinées par le shader le
 * long de ces mêmes cellules, puis les éclats se séparent pour de bon à
 * l'éclosion. L'œuf est posé : son point le plus bas est à y = 0.
 */

const EGG_R = 0.5;
const EGG_H = 0.6;
/** Allonge le haut : c'est ce qui fait un œuf plutôt qu'une boule. */
const POINT = 0.32;
const SHELL = 0.04;
const SEEDS = 38;
/** Hauteur de l'œuf, en unités 3D. */
export const EGG_HEIGHT = EGG_H * (2 + POINT);

function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const range = (a: number, b: number) => a + (b - a) * Math.random();

/** Point de la coquille dans la direction `d` (vecteur unité). */
function eggPoint(d: THREE.Vector3, out: THREE.Vector3) {
  const up = Math.max(0, d.y);
  const r = EGG_R * (1 - 0.1 * up * up);
  return out.set(d.x * r, EGG_H + EGG_H * d.y * (1 + POINT * up), d.z * r);
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _du = new THREE.Vector3();

function eggNormal(d: THREE.Vector3, out: THREE.Vector3) {
  (Math.abs(d.x) < 0.8 ? _t1.set(1, 0, 0) : _t1.set(0, 1, 0)).cross(d).normalize();
  _t2.crossVectors(d, _t1);
  const e = 1e-3;
  eggPoint(_a.copy(d).addScaledVector(_t1, e).normalize(), _b);
  eggPoint(_a.copy(d).addScaledVector(_t1, -e).normalize(), _c);
  _du.subVectors(_b, _c);
  eggPoint(_a.copy(d).addScaledVector(_t2, e).normalize(), _b);
  eggPoint(_a.copy(d).addScaledVector(_t2, -e).normalize(), _c);
  out.crossVectors(_du, _b.sub(_c)).normalize();
  if (out.dot(d) < 0) out.negate();
  return out;
}

/** Déforme la direction avant de chercher la cellule : des cassures en dents de scie. Même formule dans le shader. */
function warp(d: THREE.Vector3, out: THREE.Vector3) {
  return out.set(
    d.x + 0.07 * Math.sin(d.y * 7 + 1.3) + 0.035 * Math.sin(d.z * 17),
    d.y + 0.07 * Math.sin(d.z * 7 + 1.3) + 0.035 * Math.sin(d.x * 17),
    d.z + 0.07 * Math.sin(d.x * 7 + 1.3) + 0.035 * Math.sin(d.y * 17),
  ).normalize();
}

const seedRng = mulberry(20261115);
const seeds: THREE.Vector3[] = [];
for (let i = 0; i < SEEDS; i++) {
  const y = 1 - (2 * (i + 0.5)) / SEEDS;
  const rad = Math.sqrt(1 - y * y);
  const a = i * 2.39996323;
  seeds.push(new THREE.Vector3(
    Math.cos(a) * rad + (seedRng() - 0.5) * 0.3,
    y + (seedRng() - 0.5) * 0.22,
    Math.sin(a) * rad + (seedRng() - 0.5) * 0.3,
  ).normalize());
}

/** Les taches vertes (celles de l'œuf dessiné) : direction + rayon. */
const SPOTS = [
  [-0.55, 0.42, 0.72, 0.3], [0.5, 0.62, 0.6, 0.2], [0.55, -0.2, 0.8, 0.34], [-0.5, -0.55, 0.66, 0.2],
  [0.02, 0.1, 1, 0.13], [-0.95, -0.05, -0.2, 0.3], [0.7, 0.3, -0.65, 0.27], [-0.2, 0.75, -0.6, 0.22],
  [0.1, -0.5, -0.85, 0.3], [0.95, -0.3, -0.1, 0.16], [-0.1, 0.97, 0.2, 0.14], [-0.75, 0.2, -0.65, 0.15],
].map(([x, y, z, w]) => {
  const v = new THREE.Vector3(x, y, z).normalize();
  return new THREE.Vector4(v.x, v.y, v.z, w);
});

interface Shard { geo: THREE.BufferGeometry; centre: THREE.Vector3; seed: THREE.Vector3 }
let shardCache: Shard[] | undefined;

/** Découpe la coquille en éclats. Fait une fois : les géométries resservent à chaque œuf. */
function buildShards(): Shard[] {
  if (shardCache) return shardCache;
  const ico = new THREE.IcosahedronGeometry(1, 22);
  const pos = ico.getAttribute('position');
  const tris = pos.count / 3;
  const cells: number[][] = seeds.map(() => []);
  const d = new THREE.Vector3(), w = new THREE.Vector3();
  for (let t = 0; t < tris; t++) {
    d.set(0, 0, 0);
    for (let k = 0; k < 3; k++) d.add(_a.fromBufferAttribute(pos, t * 3 + k));
    warp(d.normalize(), w);
    let best = 0, bestD = Infinity;
    for (let i = 0; i < SEEDS; i++) {
      const dist = w.distanceToSquared(seeds[i]);
      if (dist < bestD) { bestD = dist; best = i; }
    }
    cells[best].push(t);
  }
  const keyOf = (v: THREE.Vector3) => `${Math.round(v.x * 5e3)},${Math.round(v.y * 5e3)},${Math.round(v.z * 5e3)}`;
  const shards: Shard[] = [];
  const v3 = () => [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  cells.forEach((list, id) => {
    if (!list.length) return;
    const P: number[] = [], N: number[] = [], D: number[] = [], I: number[] = [];
    const centre = new THREE.Vector3();
    const edges = new Map<string, { n: number; da: THREE.Vector3; db: THREE.Vector3 }>();
    const dirs = v3(), out = v3(), inn = v3(), nor = v3();
    const push = (p: THREE.Vector3, n: THREE.Vector3, dir: THREE.Vector3, inner: number) => {
      P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); D.push(dir.x, dir.y, dir.z); I.push(inner);
    };
    for (const t of list) {
      for (let k = 0; k < 3; k++) {
        dirs[k].fromBufferAttribute(pos, t * 3 + k).normalize();
        eggPoint(dirs[k], out[k]);
        eggNormal(dirs[k], nor[k]);
        inn[k].copy(out[k]).addScaledVector(nor[k], -SHELL);
        centre.add(out[k]);
      }
      for (let k = 0; k < 3; k++) push(out[k], nor[k], dirs[k], 0);
      for (const k of [0, 2, 1]) push(inn[k], _a.copy(nor[k]).negate(), dirs[k], 1);
      for (let k = 0; k < 3; k++) {
        const a = keyOf(dirs[k]), b = keyOf(dirs[(k + 1) % 3]);
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        const e = edges.get(key);
        if (e) e.n++;
        else edges.set(key, { n: 1, da: dirs[k].clone(), db: dirs[(k + 1) % 3].clone() });
      }
    }
    centre.divideScalar(list.length * 3);
    // La tranche : un mur sur chaque arête du bord de l'éclat.
    const oa = new THREE.Vector3(), ob = new THREE.Vector3(), ia = new THREE.Vector3(), ib = new THREE.Vector3(), n = new THREE.Vector3();
    for (const e of edges.values()) {
      if (e.n !== 1) continue;
      eggPoint(e.da, oa); eggPoint(e.db, ob);
      ia.copy(oa).addScaledVector(eggNormal(e.da, _a), -SHELL);
      ib.copy(ob).addScaledVector(eggNormal(e.db, _a), -SHELL);
      n.crossVectors(_b.subVectors(ob, oa), _c.subVectors(ia, oa)).normalize();
      // L'ordre des sommets suit la normale (tournée vers l'extérieur de l'éclat) : l'éclairage est juste des deux côtés.
      const flip = n.dot(_b.addVectors(oa, ob).multiplyScalar(0.5).sub(centre)) < 0;
      if (flip) n.negate();
      const quad: [THREE.Vector3, THREE.Vector3][] = flip
        ? [[oa, e.da], [ia, e.da], [ib, e.db], [oa, e.da], [ib, e.db], [ob, e.db]]
        : [[oa, e.da], [ib, e.db], [ia, e.da], [oa, e.da], [ob, e.db], [ib, e.db]];
      for (const [p, dir] of quad) push(p, n, dir, 1);
    }
    for (let i = 0; i < P.length; i += 3) { P[i] -= centre.x; P[i + 1] -= centre.y; P[i + 2] -= centre.z; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    geo.setAttribute('aDir', new THREE.Float32BufferAttribute(D, 3));
    geo.setAttribute('aInner', new THREE.Float32BufferAttribute(I, 1));
    geo.computeBoundingSphere();
    shards.push({ geo, centre, seed: seeds[id] });
  });
  ico.dispose();
  shardCache = shards;
  return shards;
}

function shellMaterial() {
  const uniforms = {
    uSeeds: { value: seeds },
    uSpots: { value: SPOTS },
    uTaps: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1, 0)) },
    uAll: { value: 0 },
    uGlow: { value: 0 },
    uCreamLow: { value: new THREE.Color('#ecd9a4') },
    uCreamHigh: { value: new THREE.Color('#fffbe6') },
    uSpotIn: { value: new THREE.Color('#a5d57c') },
    uSpotOut: { value: new THREE.Color('#5c9454') },
    uSpeck: { value: new THREE.Color('#a88f5a') },
    uCrack: { value: new THREE.Color('#4a3520') },
    uInside: { value: new THREE.Color('#fff5dc') },
    uGlowColor: { value: new THREE.Color('#ff9f1c') },
  };
  const material = new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
  // Pas de contour : la coquille est lisse et brillante, le trait la faisait paraître dessinée.
  material.userData.outlineParameters = { visible: false };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aDir;\nattribute float aInner;\nvarying vec3 vDir;\nvarying float vInner;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDir = aDir;\nvInner = aInner;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uSeeds[${SEEDS}];
        uniform vec4 uSpots[${SPOTS.length}];
        uniform vec4 uTaps[4];
        uniform float uAll, uGlow;
        uniform vec3 uCreamLow, uCreamHigh, uSpotIn, uSpotOut, uSpeck, uCrack, uInside, uGlowColor;
        varying vec3 vDir;
        varying float vInner;
        float eggHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float eggLine = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 d = normalize(vDir);
          vec3 col = mix(uCreamLow, uCreamHigh, smoothstep(-0.9, 0.8, d.y));
          // Les taches : des disques aux bords tremblés, plus foncés sur le pourtour.
          vec3 q = d + 0.05 * sin(d.zxy * 9.0 + 0.7) + 0.02 * sin(d.yzx * 23.0);
          for (int i = 0; i < ${SPOTS.length}; i++) {
            float s = distance(q, uSpots[i].xyz) / uSpots[i].w;
            float m = 1.0 - smoothstep(0.9, 1.0, s);
            col = mix(col, mix(uSpotIn, uSpotOut, smoothstep(0.35, 1.0, s)), m * 0.95);
          }
          // Les petits grains.
          vec3 g = d * 11.0;
          vec3 cell = floor(g);
          float h = eggHash(cell);
          vec3 centre = 0.3 + 0.4 * vec3(h, eggHash(cell + 3.1), eggHash(cell + 7.7));
          float grain = (1.0 - smoothstep(0.05, 0.1, distance(fract(g), centre))) * step(0.55, eggHash(cell + 1.7));
          col = mix(col, uSpeck, grain * 0.4);

          // Les fissures : la frontière entre les deux éclats les plus proches.
          vec3 w = normalize(d + 0.07 * sin(d.yzx * 7.0 + 1.3) + 0.035 * sin(d.zxy * 17.0));
          float f1 = 9.0, f2 = 9.0;
          for (int i = 0; i < ${SEEDS}; i++) {
            float di = distance(w, uSeeds[i]);
            if (di < f1) { f2 = f1; f1 = di; } else if (di < f2) { f2 = di; }
          }
          float reach = uAll;
          for (int i = 0; i < 4; i++) {
            float tapDist = distance(d, uTaps[i].xyz) + 0.05 * sin(d.x * 23.0 + d.y * 31.0);
            reach = max(reach, 1.0 - smoothstep(uTaps[i].w * 0.6, uTaps[i].w, tapDist));
          }
          float width = mix(0.006, 0.026, reach);
          eggLine = (1.0 - smoothstep(width * 0.4, width, f2 - f1)) * step(0.001, reach);
          col = mix(col, uCrack, eggLine * 0.9);
          // Un liseré clair le long de la fissure : l'épaisseur de la coquille.
          float lip = (1.0 - smoothstep(width, width * 2.2, f2 - f1)) * step(0.001, reach) * (1.0 - eggLine);
          col = mix(col, uCreamHigh, lip * 0.35 * (1.0 - uAll));

          diffuseColor.rgb = mix(col, uInside, step(0.5, vInner));
          eggLine *= 1.0 - step(0.5, vInner);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += uGlowColor * (eggLine + step(0.5, vInner) * 0.12) * uGlow;`);
  };
  return { material, uniforms };
}

const UP = new THREE.Vector3(0, 1, 0);


const noLine = <M extends THREE.Material>(m: M) => { m.userData.outlineParameters = { visible: false }; return m; };

/** Le nid de brindilles (un bol posé au sol, autour de l'œuf) et quelques touffes d'herbe. */
function makeNest() {
  const r = mulberry(7);
  const nest = new THREE.Group();
  const m = new THREE.Object3D();
  const col = new THREE.Color();
  // Les brindilles : des bâtons fins couchés en rond, plus hauts au milieu de l'anneau.
  const twig = new THREE.CylinderGeometry(0.02, 0.014, 1, 6).rotateZ(Math.PI / 2);
  const count = 150;
  const twigs = new THREE.InstancedMesh(twig, noLine(new THREE.MeshStandardMaterial({ roughness: 0.9 })), count);
  const browns = ['#b98a4e', '#a17440', '#d0a467', '#8c6436', '#c59a5c', '#e0bd82'];
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const k = r();
    const radius = 0.5 + k * 0.42;
    m.position.set(Math.cos(a) * radius, 0.03 + Math.sin(k * Math.PI) * 0.17 * (0.5 + r() * 0.5), Math.sin(a) * radius);
    m.rotation.set(0, -a + Math.PI / 2 + (r() - 0.5) * 0.9, (r() - 0.5) * 0.5, 'YXZ');
    m.scale.set(0.45 + r() * 0.5, 0.8 + r() * 0.7, 0.8 + r() * 0.7);
    m.updateMatrix();
    twigs.setMatrixAt(i, m.matrix);
    twigs.setColorAt(i, col.set(browns[Math.floor(r() * browns.length)]));
  }
  twigs.castShadow = twigs.receiveShadow = true;
  const bed = new THREE.Mesh(new THREE.CircleGeometry(0.72, 40).rotateX(-Math.PI / 2),
    noLine(new THREE.MeshStandardMaterial({ color: '#b08a50', roughness: 1 })));
  bed.position.y = 0.012;
  bed.receiveShadow = true;
  // L'herbe : quelques touffes de brins pointus autour du nid.
  const blade = new THREE.ConeGeometry(0.03, 0.26, 4).translate(0, 0.13, 0);
  const tuftCount = 9, perTuft = 5;
  const grass = new THREE.InstancedMesh(blade, noLine(new THREE.MeshStandardMaterial({ roughness: 0.9 })), tuftCount * perTuft);
  const greens = ['#58b547', '#69c552', '#4aa63f', '#8ad968'];
  for (let i = 0; i < tuftCount * perTuft; i++) {
    const tr = mulberry(100 + Math.floor(i / perTuft));
    const a = tr() * Math.PI * 2;
    const radius = 0.98 + tr() * 0.3;
    m.position.set(Math.cos(a) * radius + (r() - 0.5) * 0.14, 0, Math.sin(a) * radius * 0.8 + (r() - 0.5) * 0.14);
    m.rotation.set((r() - 0.5) * 0.7, r() * 3, (r() - 0.5) * 0.7);
    m.scale.set(1, 0.6 + r() * 0.9, 1);
    m.updateMatrix();
    grass.setMatrixAt(i, m.matrix);
    grass.setColorAt(i, col.set(greens[Math.floor(r() * greens.length)]));
  }
  grass.castShadow = true;
  nest.add(bed, twigs, grass);
  return nest;
}

interface Body { mesh: THREE.Object3D; v: THREE.Vector3; spin: THREE.Vector3; age: number; life: number; floor: number; base: number }
interface ShardData { home: THREE.Vector3; seed: THREE.Vector3; out: THREE.Vector3; jit: number }

export class Egg3D {
  readonly group = new THREE.Group();
  /** Nombre de fissures déjà faites. */
  taps = 0;
  private meshes: THREE.Mesh[] = [];
  private core: THREE.Mesh;
  private shell = shellMaterial();
  private chipGeo = new THREE.TetrahedronGeometry(0.035).scale(1, 0.35, 1);
  private chipMat = noLine(new THREE.MeshStandardMaterial({ color: '#fff3d2', roughness: 0.6 }));
  /** Le nid, l'œuf et les éclats qui volent. */
  readonly world = new THREE.Group();
  private time = new Timeline();
  /** La lumière chaude qui sort de l'œuf quand il s'ouvre (comme dans la démo). */
  private light = new THREE.PointLight(0xffd76a, 0, 6, 1.6);

  private bodies: Body[] = [];
  private wobbling?: { t: number; amp: number; axis: THREE.Vector3 };
  private clock = 0;
  private shaking = 0;
  private gap = 0;
  private squash = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.world);
    this.world.add(makeNest());
    this.light.position.set(0, 0.7, 0.2);
    this.world.add(this.light);
    for (const s of buildShards()) {
      const mesh = new THREE.Mesh(s.geo, this.shell.material);
      mesh.position.copy(s.centre);
      mesh.castShadow = mesh.receiveShadow = true;
      const data: ShardData = { home: s.centre, seed: s.seed, out: s.centre.clone().setY(s.centre.y - EGG_H).normalize(), jit: Math.random() };
      mesh.userData = data;
      this.group.add(mesh);
      this.meshes.push(mesh);
    }
    // La lueur à l'intérieur : on ne la voit que par les fentes, quand les éclats s'écartent.
    const glow = new THREE.MeshBasicMaterial({ color: '#ffe28a', transparent: true });
    glow.userData.outlineParameters = { visible: false };
    this.core = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), glow);
    this.core.scale.set(EGG_R * 0.86, EGG_H * 1.05, EGG_R * 0.86);
    this.core.position.y = EGG_H + 0.06;
    this.core.visible = false;
    this.group.add(this.core);
    this.world.add(this.group);
  }

  /** L'œuf se dandine (le dino bouge dedans) : amplitude en radians, amortie. */
  wobble(amp: number, axisAngle = Math.random() * Math.PI) {
    this.wobbling = { t: 0, amp, axis: new THREE.Vector3(Math.cos(axisAngle), 0, Math.sin(axisAngle)) };
  }

  /** Point de la coquille touché par ce rayon (repère du monde 3D). */
  hit(ray: THREE.Raycaster) {
    return ray.intersectObjects(this.meshes, false)[0]?.point;
  }

  /**
   * Un toucher : une fissure part de `point` (par défaut le devant de l'œuf) et
   * celles d'avant gagnent du terrain ; l'œuf s'écrase, vacille, des miettes sautent.
   */
  tap(point = new THREE.Vector3(0.08, EGG_H * 1.35, EGG_R * 0.9), crack = true) {
    const local = this.group.worldToLocal(point.clone());
    const dir = local.clone().setY((local.y - EGG_H) / (1 + POINT * 0.4)).normalize();
    const normal = point.clone().sub(new THREE.Vector3(0, EGG_H, 0)).normalize();
    this.chips(point, normal, 6);
    this.squash = 1;
    this.wobble(0.1 + this.taps * 0.04, Math.atan2(-normal.x, normal.z) + Math.PI / 2);
    if (!crack) return;
    const taps = this.shell.uniforms.uTaps.value;
    const slot = taps[this.taps % taps.length];
    taps.slice(0, this.taps).forEach((t) => {
      const from = t.w;
      this.time.tween(0.45, (k) => { t.w = from + 0.2 * cubicOut(k); });
    });
    this.taps++;
    slot.set(dir.x, dir.y, dir.z, 0);
    const reach = 0.55 + this.taps * 0.22;
    this.time.tween(0.45, (k) => { slot.w = reach * cubicOut(k); });
  }

  /** Ça craque de partout pendant `seconds` : les fissures gagnent tout l'œuf, la lumière passe, les éclats s'écartent. */
  shake(seconds: number) {
    const u = this.shell.uniforms;
    this.core.visible = true;
    this.time.tween(seconds * 0.5, (k) => { u.uAll.value = k; });
    this.time.tween(seconds, (k) => {
      u.uGlow.value = 3 * k * k;
      this.light.intensity = 4 * k * k;
      this.shaking = k;
      this.gap = 0.03 * k * k;
    });
  }

  /** Le haut de la coquille vole en éclats ; le bas reste (le dino est dedans). */
  burst() {
    this.shaking = 0;
    this.gap = 0;
    this.group.quaternion.identity();
    this.group.position.y = 0;
    this.group.scale.setScalar(1);
    this.group.updateMatrixWorld(true);
    const mat = this.core.material as THREE.MeshBasicMaterial;
    this.time.tween(0.3, (k) => { this.core.scale.multiplyScalar(1 + 0.06 * (1 - k)); mat.opacity = 1 - k; }, 0, () => { this.core.visible = false; });
    this.time.tween(0.6, (k) => { this.shell.uniforms.uGlow.value = 3 * (1 - k); });
    this.time.tween(1.2, (k) => { this.light.intensity = 6 * (1 - k) ** 2; });

    for (const m of this.meshes) {
      if ((m.userData as ShardData).seed.y > -0.12) this.launch(m, range(1, 2), range(2, 3.6), range(1, 1.5));
    }
    this.chips(new THREE.Vector3(0, 0.75, 0.2), new THREE.Vector3(0, 1, 0.4), 14);
  }

  /** Le bas de la coquille s'ouvre comme une fleur et disparaît. */
  open() {
    for (const m of this.meshes) if (m.parent === this.group) this.launch(m, range(0.6, 1.2), range(0.6, 1.5), range(1.1, 1.6));
  }

  private launch(mesh: THREE.Mesh, outward: number, up: number, life: number) {
    this.world.attach(mesh);
    const out = (mesh.userData as ShardData).out;
    this.bodies.push({
      mesh, life, age: 0, floor: 0.05, base: 1,
      v: new THREE.Vector3(out.x * outward + range(-0.4, 0.4), up + out.y * 1.5, out.z * outward + range(-0.4, 0.4)),
      spin: new THREE.Vector3(range(-9, 9), range(-9, 9), range(-9, 9)),
    });
  }

  private chips(point: THREE.Vector3, normal: THREE.Vector3, n: number) {
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(this.chipGeo, this.chipMat);
      mesh.position.copy(this.world.worldToLocal(point.clone()));
      mesh.rotation.set(range(0, 6), range(0, 6), range(0, 6));
      mesh.scale.setScalar(range(0.6, 1.6));
      mesh.castShadow = true;
      this.world.add(mesh);
      this.bodies.push({
        mesh, life: range(0.8, 1.2), age: 0, floor: 0.02, base: mesh.scale.x,
        v: normal.clone().multiplyScalar(range(0.8, 1.8)).add(new THREE.Vector3(range(-0.8, 0.8), range(1, 2.4), range(-0.8, 0.8))),
        spin: new THREE.Vector3(range(-12, 12), range(-12, 12), range(-12, 12)),
      });
    }
  }

  /** L'œuf apparaît en grandissant. */
  appear() {
    this.group.scale.setScalar(0.001);
    this.time.tween(0.6, (k) => this.group.scale.setScalar(Math.max(0.001, backOut(k))));
  }

  update(dt: number) {
    this.clock += dt;
    const t = this.clock;
    this.time.update(dt);
    const g = this.group;
    // L'œuf seul tourne tout doucement sur lui-même (le nid reste immobile) : on voit son volume.
    g.quaternion.setFromAxisAngle(UP, t * 0.18);
    if (this.wobbling) {
      const wb = this.wobbling;
      wb.t += dt;
      g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(wb.axis, wb.amp * Math.sin(wb.t * 22) * Math.exp(-wb.t * 4.5)));
      if (wb.t > 1.4) this.wobbling = undefined;
    }
    if (this.shaking > 0) {
      const amp = 0.05 + 0.13 * this.shaking;
      g.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(t * 47) * amp * 0.5, 0, Math.sin(t * 61) * amp)));
      g.position.y = Math.abs(Math.sin(t * 30)) * 0.03 * this.shaking;
    }
    if (this.squash > 0) {
      this.squash = Math.max(0, this.squash - dt * 5);
      const k = Math.sin(this.squash * Math.PI);
      g.scale.set(1 + 0.07 * k, 1 - 0.06 * k, 1 + 0.07 * k);
    }
    if (this.gap > 0) {
      for (const m of this.meshes) {
        if (m.parent !== g) continue;
        const u = m.userData as ShardData;
        m.position.copy(u.home).addScaledVector(u.out, this.gap * (0.3 + u.jit) + Math.sin(t * 40 + u.jit * 20) * this.gap * 0.25);
      }
    }
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      b.age += dt;
      b.v.y -= 9.5 * dt;
      b.mesh.position.addScaledVector(b.v, dt);
      b.mesh.rotation.x += b.spin.x * dt; b.mesh.rotation.y += b.spin.y * dt; b.mesh.rotation.z += b.spin.z * dt;
      if (b.mesh.position.y < b.floor) {
        b.mesh.position.y = b.floor;
        b.v.y = Math.abs(b.v.y) * 0.32;
        b.v.x *= 0.55; b.v.z *= 0.55;
        b.spin.multiplyScalar(0.45);
      }
      const left = b.life - b.age;
      if (left < 0.4) b.mesh.scale.setScalar(b.base * Math.max(0.001, left / 0.4));
      if (left <= 0) { this.world.remove(b.mesh); this.bodies.splice(i, 1); }
    }
  }
}
