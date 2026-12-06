import * as THREE from 'three';
import type { Food } from '../domain/models';
import { makeFood } from './fruits';
import { backOut, Timeline } from './prop';

/** Largeur du panier, en unités 3D. */
export const BASKET_WIDTH = 1.3;
const RIM = 0.52;

/** Où se posent les fruits : six en couronne, trois au-dessus, un au sommet. */
const SLOTS: [number, number, number][] = [
  [-0.36, RIM + 0.04, 0.12], [0.36, RIM + 0.04, 0.12], [0, RIM + 0.03, 0.34], [-0.2, RIM + 0.06, -0.24], [0.2, RIM + 0.06, -0.24],
  [0, RIM + 0.08, 0], [-0.19, RIM + 0.27, 0.12], [0.19, RIM + 0.27, 0.12], [0, RIM + 0.3, -0.14], [0, RIM + 0.5, 0.04],
];

function weave() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#8a5a26';
  g.fillRect(0, 0, 64, 64);
  // Deux rangs d'osier décalés, comme un tressage.
  for (const [row, shift] of [[0, 0], [1, 16]] as const) {
    for (let x = -32; x < 64; x += 32) {
      const grad = g.createLinearGradient(0, row * 32, 0, row * 32 + 32);
      grad.addColorStop(0, '#e9b869'); grad.addColorStop(0.5, '#d79a48'); grad.addColorStop(1, '#b97a30');
      g.fillStyle = grad;
      g.beginPath();
      g.roundRect(x + shift + 2, row * 32 + 3, 28, 26, 9);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 5);
  return tex;
}

/**
 * Le panier de fin de série, en 3D : un panier d'osier tressé avec son anse,
 * où tombent les fruits gagnés (un modèle par aliment). Posé à l'origine.
 */
export class Basket3D {
  readonly group = new THREE.Group();
  private fruits: (THREE.Object3D | undefined)[] = [];
  private time = new Timeline();
  private bounce = 0;

  constructor(private scene: THREE.Scene) {
    const wicker = new THREE.MeshStandardMaterial({ map: weave(), roughness: 0.75 });
    const cane = new THREE.MeshStandardMaterial({ color: '#b97a30', roughness: 0.6 });
    const profile = [[0, 0], [0.4, 0], [0.47, 0.05], [0.63, RIM], [0.58, RIM], [0.44, 0.09], [0, 0.09]].map(([r, y]) => new THREE.Vector2(r, y));
    const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 40), wicker);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.61, 0.048, 10, 44), cane);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = RIM;
    const foot = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 8, 40), cane);
    foot.rotation.x = Math.PI / 2;
    foot.position.y = 0.035;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.04, 10, 36, Math.PI), cane);
    handle.position.set(0, RIM, -0.08);
    handle.scale.y = 1.15;
    // Un fond de paille : le panier n'a jamais l'air creux.
    const straw = new THREE.Mesh(new THREE.CircleGeometry(0.57, 32), new THREE.MeshStandardMaterial({ color: '#e7c67a', roughness: 1 }));
    straw.rotation.x = -Math.PI / 2;
    straw.position.y = RIM - 0.1;
    this.group.add(body, rim, foot, handle, straw);
    this.group.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    // Un peu penché vers nous : on voit ce qu'il y a dedans.
    this.group.rotation.x = 0.22;
    scene.add(this.group);
  }

  /** Un fruit tombe dans le panier (à sa place `index`), après `delay` secondes. */
  drop(food: Food, index: number, delay = 0) {
    const fruit = makeFood(food);
    const [x, y, z] = SLOTS[index % SLOTS.length];
    fruit.scale.setScalar(1.25);
    fruit.rotation.y = (index * 2.4) % (Math.PI * 2) - Math.PI;
    fruit.position.set(x, y + 2.4, z);
    fruit.visible = false;
    this.group.add(fruit);
    this.fruits[index] = fruit;
    this.time.tween(0.45, (k) => {
      fruit.visible = true;
      // Chute puis petit rebond.
      const fall = k < 0.7 ? 1 - (k / 0.7) ** 2 : 0.06 * Math.sin(((k - 0.7) / 0.3) * Math.PI);
      fruit.position.y = y + 2.4 * fall;
    }, delay, () => { this.bounce = 1; });
  }

  /** Le fruit `index` saute du panier jusqu'à `target` (monde 3D) en rapetissant, puis disparaît. */
  take(index: number, target: THREE.Vector3, seconds = 0.26) {
    const fruit = this.fruits[index];
    if (!fruit) return;
    this.fruits[index] = undefined;
    this.scene.attach(fruit);
    const from = fruit.position.clone();
    const scale = fruit.scale.x;
    const hop = 0.25 + from.distanceTo(target) * 0.12;
    this.time.tween(seconds, (k) => {
      fruit.position.lerpVectors(from, target, k * k * (3 - 2 * k));
      fruit.position.y += Math.sin(k * Math.PI) * hop;
      fruit.rotation.z += 0.12;
      fruit.scale.setScalar(scale * (1 - 0.65 * k * k));
    }, 0, () => this.scene.remove(fruit));
  }

  /** Le panier apparaît en grandissant. */
  appear() {
    this.group.scale.setScalar(0.001);
    this.time.tween(0.35, (k) => this.group.scale.setScalar(Math.max(0.001, backOut(k))));
  }

  update(dt: number) {
    this.time.update(dt);
    // Le panier tourne doucement sur lui-même tant qu'il est là (il reste penché vers nous).
    this.group.rotation.y += dt * 0.22;
    if (this.bounce > 0) {
      // Chaque fruit qui tombe fait un peu ployer le panier.
      this.bounce = Math.max(0, this.bounce - dt * 6);
      const k = Math.sin(this.bounce * Math.PI) * 0.04;
      this.group.scale.set(1 + k, 1 - k, 1 + k);
    }
  }
}
