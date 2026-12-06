import Phaser from 'phaser';
import * as THREE from 'three';
import { Stage } from './stage';

/** Taille maximale du rendu (pixels) : au-delà, on rend plus petit et Phaser agrandit. */
const MAX_CANVAS = 1600;

let uid = 0;

export interface PropView {
  /** Pixels d'écran pour une unité 3D. */
  unitPx: number;
  /** Largeur et hauteur visibles, en unités 3D (l'objet est posé à l'origine, au milieu). */
  width: number;
  height: number;
  /** Hauteur visible sous le sol (unités 3D). */
  below?: number;
  /** Rendu plus fin que l'écran (1,5 = une fois et demie), réduit ensuite : bords plus doux. */
  supersample?: number;
  /** Le sol reçoit l'ombre de l'objet. */
  shadow?: boolean;
}

/** Petites animations au temps du rendu 3D (indépendantes des tweens de Phaser). */
export class Timeline {
  private items: { t: number; dur: number; fn: (k: number) => void; done?: () => void }[] = [];

  /** `fn(k)` appelé de 0 à 1 pendant `dur` secondes, après `delay`. */
  tween(dur: number, fn: (k: number) => void, delay = 0, done?: () => void) {
    this.items.push({ t: -delay, dur, fn, done });
  }

  after(delay: number, done: () => void) {
    this.tween(1e-4, () => undefined, delay, done);
  }

  update(dt: number) {
    for (const item of [...this.items]) {
      item.t += dt;
      if (item.t < 0) continue;
      const k = Math.min(1, item.t / item.dur);
      item.fn(k);
      if (k >= 1) {
        this.items.splice(this.items.indexOf(item), 1);
        item.done?.();
      }
    }
  }
}

export const backOut = (k: number) => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2;
export const cubicOut = (k: number) => 1 - (1 - k) ** 3;

/**
 * Un objet 3D (œuf, panier…) affiché dans Phaser comme une image, avec les
 * lumières et le contour du dino (`Stage`). L'image est posée par son point
 * au sol : `image.x, image.y` est l'origine du monde 3D.
 */
export class Prop3D {
  readonly stage: Stage;
  readonly image: Phaser.GameObjects.Image;
  /** Appelé avant chaque image rendue (`dt` en secondes). */
  onUpdate?: (dt: number) => void;
  private feet: { x: number; y: number };
  /** Pixels du canvas pour une unité 3D (au niveau du sol). */
  private ppu: number;
  private key: string;
  private glTex?: Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper;
  private last = -1;

  constructor(private scene: Phaser.Scene, x: number, y: number, view: PropView) {
    const k = Math.min(view.supersample ?? 1, MAX_CANVAS / (Math.max(view.width, view.height) * view.unitPx));
    const cw = Math.round(view.width * view.unitPx * k);
    const ch = Math.round(view.height * view.unitPx * k);
    this.stage = new Stage(cw, ch, view.height);
    // Le studio cadre 0,12 sous le sol : on décale la caméra pour en voir `below`.
    this.stage.camera.position.y += 0.12 - (view.below ?? 0.12);
    this.stage.camera.updateMatrixWorld();

    if (view.shadow) {
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ opacity: 0.2 }));
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      ground.material.userData.outlineParameters = { visible: false };
      this.stage.scene.add(ground);
    }

    this.feet = this.stage.project(new THREE.Vector3(0, 0, 0));
    this.ppu = this.feet.y - this.stage.project(new THREE.Vector3(0, 1, 0)).y;

    this.key = `prop3d-${uid++}`;
    const gl = scene.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
    this.stage.render();
    this.glTex = gl.canvasToTexture(this.stage.canvas, undefined, true);
    scene.textures.addGLTexture(this.key, this.glTex);
    this.image = scene.add.image(x, y, this.key).setOrigin(this.feet.x / cw, this.feet.y / ch).setScale(view.unitPx / this.ppu);

    const onUpdate = () => this.frame();
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, onUpdate);
    this.image.once(Phaser.GameObjects.Events.DESTROY, () => {
      scene.events.off(Phaser.Scenes.Events.POST_UPDATE, onUpdate);
      this.stage.dispose();
      if (scene.textures.exists(this.key)) scene.textures.remove(this.key);
      this.glTex = undefined;
    });
  }

  private frame() {
    if (!this.image.active || !this.image.visible) return;
    const now = this.scene.time.now;
    const elapsed = this.last < 0 ? 33 : now - this.last;
    if (elapsed < 24) return;
    this.last = now;
    this.onUpdate?.(Math.min(0.05, elapsed / 1000));
    this.stage.render();
    if (this.glTex) (this.scene.renderer as Phaser.Renderer.WebGL.WebGLRenderer).updateCanvasTexture(this.stage.canvas, this.glTex, false, true);
  }

  /** Zone sensible au toucher : un rectangle posé au sol, en unités 3D. */
  hitBox(width: number, height: number) {
    return new Phaser.Geom.Rectangle(this.feet.x - (width / 2) * this.ppu, this.feet.y - height * this.ppu, width * this.ppu, height * this.ppu);
  }

  /** Point du monde 3D → coordonnées de l'écran (monde Phaser). */
  toScreen(v: THREE.Vector3) {
    const c = this.stage.project(v);
    return new Phaser.Math.Vector2(
      this.image.x + (c.x - this.feet.x) * this.image.scaleX,
      this.image.y + (c.y - this.feet.y) * this.image.scaleY,
    );
  }

  /** Coordonnées de l'écran → rayon dans le monde 3D. */
  rayAt(x: number, y: number) {
    const cx = (x - this.image.x) / this.image.scaleX + this.feet.x;
    const cy = (y - this.image.y) / this.image.scaleY + this.feet.y;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((cx / this.stage.canvas.width) * 2 - 1, 1 - (cy / this.stage.canvas.height) * 2), this.stage.camera);
    return ray;
  }

  /** Coordonnées de l'écran → point 3D sur le plan vertical de profondeur `z`. */
  pointAt(x: number, y: number, z = 0) {
    const { origin, direction } = this.rayAt(x, y).ray;
    return origin.clone().addScaledVector(direction, (z - origin.z) / direction.z);
  }

  destroy() {
    this.image.destroy();
  }
}
