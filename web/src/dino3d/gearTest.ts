import { ITEMS, type Slot } from '../content/items';
import { DINO_COLORS } from '../dino/parts';
import { Accessories } from './accessories';
import { Gear, GEAR_FIT, type GearFit } from './gear';
import { createDino, preloadModels } from './model';
import { DinoRig } from './rig';
import { Stage } from './stage';

/**
 * Page d'essai du vestiaire 3D (`vestiaire3d.html`, développement seulement) :
 * le dino du jeu, animé, qu'on tourne au doigt, et tous les équipements à
 * mettre et enlever (un par emplacement, comme dans le jeu). La case « objets
 * actuels » remet ceux de `items.glb` pour comparer.
 * Dans l'URL : `?wear=crown,glasses&yaw=30&clip=wave&old=1`.
 */
const q = new URLSearchParams(location.search);
const SLOT_NAMES: Record<Slot, string> = {
  head: 'Tête', eyes: 'Yeux', neck: 'Cou', waist: 'Taille', back: 'Dos', hand: 'Main', floor: 'Par terre',
};
const BASES = ['idle', 'talk', 'run', 'sleep'];
const REACTIONS = ['wave', 'cheer', 'dance', 'hop', 'spin', 'eat', 'celebrate', 'clap', 'sad', 'roar', 'yawn'];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (parent: HTMLElement, text: string, onClick: () => void) => {
  const b = document.createElement('button');
  b.textContent = text;
  b.addEventListener('click', onClick);
  parent.append(b);
  return b;
};

(async () => {
  await preloadModels();
  const canvas = $<HTMLCanvasElement>('stage');
  const stage = new Stage(680, 800, 3.7, canvas);
  // Un peu de sol sous les pieds : on voit en entier ce qui est posé par terre.
  stage.camera.position.y -= 0.22;
  stage.camera.updateMatrixWorld();
  // Gros plans : la caméra glisse (sans tourner) et zoome.
  const home = stage.camera.position.clone();
  const frame3d = (zoom: number, x = 0, y = 0) => {
    stage.camera.position.set(home.x + x, home.y + y, home.z);
    stage.camera.zoom = zoom;
    stage.camera.updateProjectionMatrix();
    stage.camera.updateMatrixWorld();
  };

  let color = Number(q.get('color') ?? 2);
  let old = !!q.get('old');
  let yaw = (Number(q.get('yaw') ?? 20) * Math.PI) / 180;
  let base = 'idle';
  const worn = new Map<Slot, string>();
  for (const id of (q.get('wear') ?? '').split(',')) {
    const item = ITEMS.find((i) => i.id === id);
    if (item) worn.set(item.slot, id);
  }

  let rig!: DinoRig;
  let wear!: { dress(ids: readonly string[]): void; update(): void };
  const buttons = new Map<string, HTMLButtonElement>();

  const dress = () => {
    wear.dress([...worn.values()]);
    for (const [id, b] of buttons) b.classList.toggle('on', worn.get(ITEMS.find((i) => i.id === id)!.slot) === id);
  };

  /** (Re)crée le dino : autre couleur, ou autres objets (nouveaux / actuels). */
  const build = () => {
    if (rig) stage.scene.remove(rig.pivot);
    const model = createDino(color);
    rig = new DinoRig(model);
    stage.scene.add(rig.pivot);
    wear = old ? new Accessories(model) : new Gear(model);
    rig.setBase(base, 0);
    dress();
  };

  // Les équipements, rangés par emplacement.
  const slots = $('slots');
  for (const slot of Object.keys(SLOT_NAMES) as Slot[]) {
    const title = document.createElement('h2');
    title.textContent = SLOT_NAMES[slot];
    const row = document.createElement('div');
    row.className = 'row';
    slots.append(title, row);
    for (const item of ITEMS.filter((i) => i.slot === slot)) {
      buttons.set(item.id, button(row, item.name.replace(/^(le |la |les |l')/, ''), () => {
        if (worn.get(slot) === item.id) worn.delete(slot); else worn.set(slot, item.id);
        dress();
      }));
    }
  }
  $('none').addEventListener('click', () => { worn.clear(); dress(); });
  // Tenue suivante : l'objet suivant de chaque emplacement, pour tout passer en revue vite.
  let outfit = -1;
  $('next').addEventListener('click', () => {
    outfit++;
    for (const slot of Object.keys(SLOT_NAMES) as Slot[]) {
      const list = ITEMS.filter((i) => i.slot === slot);
      worn.set(slot, list[outfit % list.length].id);
    }
    dress();
  });
  $<HTMLInputElement>('old').checked = old;
  $('old').addEventListener('change', (e) => { old = (e.target as HTMLInputElement).checked; build(); });

  DINO_COLORS.forEach((c, i) => {
    const b = button($('colors'), '', () => { color = i; build(); });
    b.className = 'dot';
    b.style.background = c.skin;
  });
  for (const [name, deg] of [['Face', 0], ['3/4', 30], ['Profil', 90], ['Dos', 180], ['Autre profil', -90]] as const) {
    button($('angles'), name, () => { yaw = (deg * Math.PI) / 180; });
  }
  for (const [name, zoom, x, y] of [['Entier', 1, 0, 0], ['Tête', 2, 0, -0.1], ['Main', 3.2, 0.36, -1], ['Corps', 1.6, 0, -0.7]] as const) {
    button($('zooms'), name, () => frame3d(zoom, x, y));
  }
  for (const name of BASES) button($('clips'), name, () => { base = name; rig.setBase(name); });
  for (const name of REACTIONS) button($('clips'), name, () => rig.play(name));

  // Glisser pour tourner.
  let dragging = false;
  canvas.addEventListener('pointerdown', (e) => { dragging = true; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointerup', () => { dragging = false; });
  canvas.addEventListener('pointermove', (e) => { if (dragging) yaw += e.movementX * 0.012; });

  build();
  if (q.get('clip')) rig.play(q.get('clip')!);

  const frame = () => {
    rig.pose.yaw = yaw;
    rig.apply();
    wear.update();
    stage.render();
    requestAnimationFrame(frame);
  };
  frame();

  // Pour régler un objet depuis la console : gearTest.fit('crown', { at: [0, 1.7, 0.1] }).
  Object.assign(window, {
    gearTest: {
      wear: (...ids: string[]) => { worn.clear(); for (const id of ids) { const it = ITEMS.find((i) => i.id === id); if (it) worn.set(it.slot, id); } dress(); },
      yaw: (deg: number) => { yaw = (deg * Math.PI) / 180; },
      zoom: frame3d,
      play: (name: string) => rig.play(name),
      fit: (id: string, fit: Partial<GearFit>) => { Object.assign(GEAR_FIT[id], fit); const keep = [...worn.values()]; wear.dress([]); wear.dress(keep); },
      shot: () => { rig.pose.yaw = yaw; rig.apply(); wear.update(); stage.render(); return canvas.toDataURL('image/jpeg', 0.8); },
    },
  });
  document.title = 'Vestiaire 3D — prêt';
})();
