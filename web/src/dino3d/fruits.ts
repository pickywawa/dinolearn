import * as THREE from 'three';
import type { Food } from '../domain/models';

/**
 * Les aliments en 3D, fabriqués par le code avec des formes simples (style
 * jouet, comme le dino). Chacun tient dans une boule d'environ 0,2 de rayon,
 * centrée sur l'origine.
 */

const SPHERE = new THREE.SphereGeometry(1, 24, 16);

const mat = (color: string, roughness = 0.45, map?: THREE.Texture) => new THREE.MeshStandardMaterial({ color, roughness, map });

function ball(r: number, color: string, at: [number, number, number] = [0, 0, 0], stretch: [number, number, number] = [1, 1, 1], roughness?: number) {
  const m = new THREE.Mesh(SPHERE, mat(color, roughness));
  m.scale.set(r * stretch[0], r * stretch[1], r * stretch[2]);
  m.position.set(...at);
  return m;
}

/** Forme de révolution : profil (rayon, hauteur) du bas vers le haut. */
function lathe(profile: [number, number][], material: THREE.Material) {
  return new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 28), material);
}

function stem(y: number, height = 0.07, lean = 0.25) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.016, height, 6).translate(0, height / 2, 0), mat('#6b4a2b', 0.8));
  m.position.y = y;
  m.rotation.z = lean;
  return m;
}

function leaf(at: [number, number, number], size = 0.075, turn = 0, color = '#5fb548') {
  const m = ball(size, color, at, [1, 0.14, 0.5], 0.6);
  m.rotation.set(0, turn, 0.5, 'YXZ');
  m.position.x += Math.cos(turn) * size * 0.8;
  m.position.z -= Math.sin(turn) * size * 0.8;
  return m;
}

/** Texture dessinée sur un petit canvas (pépins, rayures, écailles). */
function painted(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function dots(g: CanvasRenderingContext2D, s: number, color: string, count: number, r: number, seed = 1) {
  g.fillStyle = color;
  let n = seed;
  const rnd = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  for (let i = 0; i < count; i++) {
    g.beginPath();
    g.ellipse(rnd() * s, rnd() * s, r * 0.7, r, 0, 0, Math.PI * 2);
    g.fill();
  }
}

function apple(color: string, dark: string) {
  const body = lathe([[0, -0.13], [0.08, -0.155], [0.15, -0.09], [0.175, 0.01], [0.15, 0.11], [0.08, 0.155], [0.025, 0.135], [0, 0.12]], mat(color, 0.3));
  return [body, ball(0.03, dark, [0, 0.118, 0], [1, 0.3, 1]), stem(0.11, 0.09), leaf([0.01, 0.17, 0], 0.07, 0.3)];
}

function banana() {
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.18, 0.05, 0), new THREE.Vector3(0, -0.17, 0), new THREE.Vector3(0.18, 0.08, 0));
  const yellow = mat('#ffd93b', 0.4);
  const body = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.052, 10), yellow);
  const a = ball(0.052, '#ffd93b', [-0.18, 0.05, 0], [1, 1, 1], 0.4);
  const b = ball(0.052, '#ffd93b', [0.18, 0.08, 0], [1, 1, 1], 0.4);
  return [body, a, b, ball(0.022, '#5a4326', [-0.215, 0.085, 0]), ball(0.026, '#7a8f2e', [0.21, 0.125, 0], [0.8, 1.4, 0.8])];
}

function strawberry() {
  const skin = painted(128, (g, s) => {
    g.fillStyle = '#ee2f3c'; g.fillRect(0, 0, s, s);
    dots(g, s, '#ffe08a', 70, 3.2, 7);
  });
  skin.wrapS = THREE.RepeatWrapping;
  const body = lathe([[0, -0.18], [0.05, -0.14], [0.12, -0.03], [0.155, 0.06], [0.13, 0.125], [0.06, 0.15], [0, 0.15]], mat('#ffffff', 0.4, skin));
  const top = [0, 1, 2, 3, 4].map((i) => leaf([0, 0.15, 0], 0.07, (i / 5) * Math.PI * 2, '#4aa63f'));
  return [body, ...top, stem(0.15, 0.05, 0.1)];
}

function cherries() {
  const tube = (from: THREE.Vector3) => new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, new THREE.Vector3(from.x * 0.6, 0.12, 0), new THREE.Vector3(0.02, 0.19, 0)), 8, 0.008, 5),
    mat('#5f8f2f', 0.7));
  return [
    ball(0.09, '#d81e3a', [-0.09, -0.08, 0.01], [1, 0.95, 1], 0.2), ball(0.09, '#c41832', [0.1, -0.1, -0.01], [1, 0.95, 1], 0.2),
    tube(new THREE.Vector3(-0.09, 0, 0.01)), tube(new THREE.Vector3(0.1, -0.02, -0.01)), leaf([0.02, 0.19, 0], 0.07, 0.2),
  ];
}

function grapes() {
  const parts: THREE.Object3D[] = [];
  const rows = [[4, 0.1], [3, 0.03], [2, -0.05], [1, -0.125]] as const;
  for (const [n, y] of rows) {
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.085;
      parts.push(ball(0.052, i % 2 ? '#8e4bc2' : '#7b3fb0', [x, y, 0.02 * (i % 2)], [1, 1, 1], 0.25));
      if (n > 1 && i < n - 1) parts.push(ball(0.05, '#9a58cc', [x + 0.043, y - 0.035, 0.065], [1, 1, 1], 0.25));
    }
  }
  return [...parts, stem(0.13, 0.07, 0.15), leaf([0.01, 0.16, 0], 0.07, 0.4)];
}

function tangerine() {
  return [ball(0.165, '#ff9a1f', [0, 0, 0], [1, 0.86, 1], 0.55), ball(0.03, '#4d8f34', [0, 0.14, 0], [1, 0.35, 1]), leaf([0, 0.145, 0], 0.075, 0.5)];
}

function pear() {
  const body = lathe([[0, -0.19], [0.09, -0.18], [0.15, -0.1], [0.145, -0.01], [0.09, 0.08], [0.065, 0.14], [0.035, 0.18], [0, 0.185]], mat('#cddc4a', 0.4));
  return [body, stem(0.175, 0.08, 0.3)];
}

function lemon() {
  const body = lathe([[0, -0.2], [0.03, -0.185], [0.1, -0.11], [0.132, 0], [0.1, 0.11], [0.03, 0.185], [0, 0.2]], mat('#ffe14a', 0.5));
  body.rotation.z = Math.PI / 2 - 0.3;
  return [body];
}

function watermelon() {
  const flesh = painted(128, (g, s) => {
    g.fillStyle = '#2f8f3f'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#e8f5d0'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.47, 0, 7); g.fill();
    g.fillStyle = '#f2414f'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.42, 0, 7); g.fill();
    g.fillStyle = '#2b1d1a';
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      g.beginPath(); g.ellipse(s / 2 + Math.cos(a) * s * 0.27, s / 2 + Math.sin(a) * s * 0.27, 3, 5.5, a + Math.PI / 2, 0, 7); g.fill();
    }
  });
  const r = 0.21, open = Math.PI / 2.4;
  const face = () => new THREE.Mesh(new THREE.CircleGeometry(r, 24, Math.PI / 2, Math.PI),
    new THREE.MeshStandardMaterial({ map: flesh, roughness: 0.5, side: THREE.DoubleSide }));
  const second = face();
  second.rotation.y = open;
  const rind = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16, 0, open), mat('#2f8f3f', 0.4));
  // La tranche est posée sur sa peau.
  const turn = new THREE.Group().add(rind, face(), second);
  turn.rotation.y = -open / 2;
  const slice = new THREE.Group().add(turn);
  slice.rotation.z = Math.PI / 2;
  slice.position.y = 0.1;
  return [slice];
}

function peach() {
  return [
    ball(0.165, '#ffb066', [0, 0, 0], [1, 0.95, 1], 0.7), ball(0.16, '#ff8674', [0.035, -0.01, 0.03], [1, 0.95, 1], 0.7),
    stem(0.13, 0.05, 0.2), leaf([0, 0.16, 0], 0.08, 0.7),
  ];
}

function pineapple() {
  const skin = painted(128, (g, s) => {
    g.fillStyle = '#eaa52a'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#a8651a'; g.lineWidth = 4;
    for (let i = -s; i < s * 2; i += 16) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + s, s); g.stroke();
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i - s, s); g.stroke();
    }
  });
  skin.wrapS = skin.wrapT = THREE.RepeatWrapping;
  skin.repeat.set(2, 1);
  const body = new THREE.Mesh(SPHERE, mat('#ffffff', 0.6, skin));
  body.scale.set(0.125, 0.15, 0.125);
  body.position.y = -0.06;
  const crown = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.15, 5).translate(0, 0.075, 0), mat('#3f9a3a', 0.6));
    spike.position.y = 0.07;
    if (i > 0) spike.rotation.set(0, (i / 6) * Math.PI * 2, 0.55, 'YXZ');
    return spike;
  });
  return [body, ...crown];
}

function kiwi() {
  const cut = painted(128, (g, s) => {
    g.fillStyle = '#8a6a3a'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#8fce4a'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.46, 0, 7); g.fill();
    g.fillStyle = '#b9e36a'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.3, 0, 7); g.fill();
    g.fillStyle = '#f4f7d6'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.13, 0, 7); g.fill();
    g.fillStyle = '#2b1d1a';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      g.beginPath(); g.ellipse(s / 2 + Math.cos(a) * s * 0.22, s / 2 + Math.sin(a) * s * 0.22, 2, 4, a + Math.PI / 2, 0, 7); g.fill();
    }
  });
  const half = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#8a6a3a', 0.95));
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.17, 28), mat('#ffffff', 0.5, cut));
  face.rotation.x = -Math.PI / 2;
  const group = new THREE.Group().add(half, face);
  // La tranche regarde vers nous.
  group.rotation.x = 1.0;
  group.position.y = 0.03;
  return [group];
}

function mango() {
  const skin = painted(64, (g, s) => {
    const grad = g.createLinearGradient(0, 0, s, s);
    grad.addColorStop(0, '#f2453a'); grad.addColorStop(0.5, '#ffb52e'); grad.addColorStop(1, '#8fc23f');
    g.fillStyle = grad; g.fillRect(0, 0, s, s);
  });
  const body = new THREE.Mesh(SPHERE, mat('#ffffff', 0.4, skin));
  body.scale.set(0.14, 0.185, 0.125);
  body.rotation.z = 0.45;
  return [body, ball(0.018, '#6b4a2b', [-0.075, 0.165, 0])];
}

function blueberries() {
  const spots: [number, number, number][] = [[-0.09, -0.06, 0], [0.09, -0.07, 0.01], [0, -0.05, 0.1], [0.0, 0.06, 0.02], [-0.02, -0.07, -0.09]];
  return spots.flatMap((at) => [
    ball(0.085, '#4458b0', at, [1, 0.92, 1], 0.5),
    ball(0.028, '#27336e', [at[0], at[1] + 0.07, at[2] + 0.02], [1, 0.4, 1]),
  ]);
}

function melon() {
  const skin = painted(128, (g, s) => {
    g.fillStyle = '#d9c98a'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#9db564';
    for (let i = 0; i < 10; i++) g.fillRect((i / 10) * s, 0, s * 0.03, s);
    dots(g, s, '#efe3b4', 160, 1.6, 11);
  });
  const body = new THREE.Mesh(SPHERE, mat('#ffffff', 0.75, skin));
  body.scale.setScalar(0.185);
  return [body, ball(0.03, '#7c8f4a', [0, 0.18, 0], [1, 0.5, 1])];
}

function coconut() {
  const eyes: [number, number, number][] = [[-0.04, 0.12, 0.115], [0.04, 0.12, 0.115], [0, 0.065, 0.16]];
  return [ball(0.175, '#7a4f2a', [0, 0, 0], [1, 1, 1], 1), ...eyes.map((at) => ball(0.024, '#3d2512', at, [1, 1, 0.5], 1))];
}

function cake() {
  const layer = (r: number, h: number, y: number, color: string) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28), mat(color, 0.6));
    m.position.y = y;
    return m;
  };
  return [
    layer(0.17, 0.09, -0.115, '#f1c98a'), layer(0.172, 0.03, -0.055, '#ff8fb0'), layer(0.17, 0.09, 0.005, '#f1c98a'),
    layer(0.178, 0.04, 0.07, '#fff3f6'),
    ...[0, 1, 2, 3, 4, 5].map((i) => ball(0.032, '#fff3f6', [Math.cos(i * 1.047) * 0.14, 0.1, Math.sin(i * 1.047) * 0.14])),
    ball(0.045, '#d81e3a', [0, 0.125, 0], [1, 1, 1], 0.2),
  ];
}

const BUILDERS: Record<Food, () => THREE.Object3D[]> = {
  'red-apple': () => apple('#e8303a', '#9c1f28'),
  'green-apple': () => apple('#8fd148', '#5e9a2c'),
  banana, strawberry, cherries, grapes, tangerine, pear, lemon, watermelon, peach, pineapple,
  'kiwi-fruit': kiwi, mango, blueberries, melon, coconut, cake,
};

/** Le modèle 3D d'un aliment. */
export function makeFood(food: Food) {
  const group = new THREE.Group();
  group.add(...(BUILDERS[food] ?? BUILDERS['red-apple'])());
  group.traverse((o) => { o.castShadow = true; });
  return group;
}
