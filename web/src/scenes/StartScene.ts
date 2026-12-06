import Phaser from 'phaser';
import { app } from '../core/app';
import { preloadFrench } from '../core/voicePrep';
import { vibrate } from '../core/haptics';
import { Music } from '../core/music';
import { ears } from '../core/ears';
import { Sfx } from '../core/sfx';
import { Dino } from '../dino/Dino';
import { DINO_COLORS } from '../dino/parts';
import { Egg3D, EGG_HEIGHT } from '../dino3d/egg';
import { Prop3D } from '../dino3d/prop';
import { Guide } from '../ui/Guide';
import { growthFactor, unit } from '../ui/scenery';
import { backdropPoint, drawBackdrop, VOLCANO_MOUND } from '../ui/backdrop';
import { HelloScene } from './HelloScene';

/** Nombre de touchers pour faire éclore l'œuf. */
const TAPS_TO_HATCH = 4;

/**
 * Premier écran. Au premier lancement (et pour chaque nouvel enfant) : un œuf
 * en 3D qui tremble ; chaque toucher le fissure (le téléphone vibre), et au quatrième
 * il éclot : un bébé dino d'une couleur au hasard parmi 10 sort et se présente
 * (puis, au tout premier lancement, demande le prénom et l'âge, et un parent),
 * sans quitter cette page (voir HelloScene).
 * Les fois suivantes, on passe directement à l'accueil, où le dino dort sur
 * sa motte en attendant qu'on le réveille.
 * Le premier toucher débloque aussi le son et la voix (obligatoire sur iOS).
 */
export class StartScene extends HelloScene {
  /** Centre de l'œuf (sur la motte). */
  private ex = 0;
  private ey = 0;
  /** Haut de la motte, là où le dino a les pieds (le même point qu'à l'accueil). */
  private ground = 0;

  constructor() {
    super('Start');
  }

  create() {
    this.initBase();
    const bg = drawBackdrop(this, 'volcano', { animatedHome: true });
    const u = unit(this);
    // L'œuf est posé sur la motte de terre du décor (là où le dino vivra ensuite).
    const mound = backdropPoint(this, bg, VOLCANO_MOUND.x, VOLCANO_MOUND.y);
    this.ex = mound.x;
    this.ground = Math.min(mound.y, this.scale.height * 0.97);
    this.ey = this.ground - u * 0.21;
    this.guide = new Guide(this, u * 0.2);
    // Premier lancement (pas encore d'enfant) ou nouvel enfant : l'œuf à faire éclore.
    const setup = !app.profiles.pin || app.profiles.count === 0;
    // Dino déjà éclos : pas d'écran à part, il dort sur sa motte à l'accueil.
    if (!setup && app.progress.hatched) {
      this.scene.start('Home');
      return;
    }
    this.egg(setup);
  }

  /** Le premier geste de l'enfant : débloque l'audio (navigateurs mobiles). */
  private wake() {
    if (app.awake) return;
    app.voice.unlock();
    Sfx.unlock();
    Music.unlock();
    // Le son du micro aussi (iOS ne le permet que pendant un toucher) : le dino pourra écouter tout seul.
    ears.wake();
    app.awake = true;
  }



  private egg(setup: boolean) {
    const u = unit(this);
    // Le nouvel enfant voit son prénom au-dessus de son œuf.
    if (!setup && app.progress.name) {
      this.add.text(this.ex, this.ey - u * 0.32, app.progress.name, {
        fontFamily: 'Andika, Arial, sans-serif', fontSize: `${Math.round(u * 0.09)}px`, color: '#ffffff', fontStyle: 'bold',
        stroke: '#2d3354', strokeThickness: Math.round(u * 0.014),
      }).setOrigin(0.5);
    }
    // L'œuf en 3D, posé sur la motte ; la vue est large : les éclats de coquille y volent à l'éclosion.
    const prop = new Prop3D(this, this.ex, this.ground, {
      unitPx: (u * 0.42) / EGG_HEIGHT, width: 4.6, height: 3.8, below: 0.4, shadow: true, supersample: 1.5,
    });
    prop.image.setDepth(3);
    const egg = new Egg3D(prop.stage.scene);
    egg.appear();
    prop.onUpdate = (dt) => egg.update(dt);

    let taps = 0;
    let hatching = false;
    // L'œuf se dandine de plus en plus fort à mesure qu'il se fissure.
    this.time.addEvent({ delay: 1500, loop: true, callback: () => { if (!hatching) egg.wobble(0.05 + taps * 0.035); } });
    this.guide.tap({ x: this.ex + u * 0.05, y: (this.ey + u * 0.02) });

    const zone = this.add.zone(this.ex, this.ey, u * 0.5, u * 0.6).setInteractive({ useHandCursor: true });
    zone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (hatching) return;
      // Le dino demandera son prénom à l'enfant : le pack de reconnaissance (français) se télécharge pendant ce temps.
      if (setup && taps === 0) void preloadFrench();
      this.wake();
      this.guide.hide();
      taps++;
      Sfx.play('crack');
      vibrate(80);
      // La fissure part de l'endroit touché (ou du devant de l'œuf si le doigt est tombé à côté).
      egg.tap(egg.hit(prop.rayAt(pointer.worldX, pointer.worldY)), taps < TAPS_TO_HATCH);
      if (taps < TAPS_TO_HATCH) {
        void app.voice.line(`egg.${taps}`);
        // On encourage à toucher encore.
        this.armIdle([[2500, () => this.guide.tap({ x: this.ex + u * 0.05, y: (this.ey + u * 0.02) })]]);
        return;
      }
      hatching = true;
      this.clearIdle();
      zone.disableInteractive();
      this.run(() => this.hatch(prop, egg, setup));
    });
  }

  /** La coquille vole en éclats, le bébé dino en sort, puis il se présente. */
  private async hatch(prop: Prop3D, egg: Egg3D, setup: boolean) {
    const u = unit(this);
    // Une couleur que les frères et sœurs n'ont pas (si possible).
    const taken = new Set(app.profiles.ids.filter((id) => id !== app.profiles.activeId)
      .map((id) => app.profiles.progressOf(id)).filter((c) => c.hatched).map((c) => c.color));
    const free = DINO_COLORS.map((_, i) => i).filter((i) => !taken.has(i));
    const pool = free.length ? free : DINO_COLORS.map((_, i) => i);
    const color = pool[Math.floor(app.rng() * pool.length)];
    app.progress.hatch(color);
    // Ça craque de partout : le téléphone vibre avant que l'œuf s'ouvre…
    Sfx.play('crack');
    vibrate([120, 60, 120, 60, 120]);
    egg.shake(0.9);
    this.time.delayedCall(250, () => Sfx.play('crack'));
    this.time.delayedCall(560, () => Sfx.play('crack'));
    await this.wait(900);
    // … et pendant qu'il s'ouvre.
    Sfx.play('hatch');
    vibrate([300, 80, 200, 80, 400]);
    egg.burst();
    // Le dino jaillit du milieu de l'œuf, devant le nid : il grandit en sautant, puis retombe au centre,
    // à la place et à la taille qu'il aura à l'accueil (comme dans la page de démo).
    const height = u * 0.62 * growthFactor(app.progress.dino.level);
    const size = height / Dino.HEIGHT;
    // D'abord derrière la coquille (il est encore dedans), puis devant le nid une fois le haut de l'œuf envolé.
    const dino = this.dino = new Dino(this, this.ex, this.ground, height, color).setDepth(2).setScale(size * 0.3);
    this.time.delayedCall(280, () => dino.active && dino.setDepth(4));
    dino.react('hatch');
    this.tweens.add({ targets: dino, scale: size, duration: 750, ease: 'Back.easeOut' });
    this.tweens.addCounter({
      from: 0, to: 1, duration: 700, ease: 'Linear',
      onUpdate: (tw) => dino.setY(this.ground - Math.sin((tw.getValue() ?? 0) * Math.PI) * height * 0.32),
      onComplete: () => dino.setY(this.ground),
    });
    const p = this.add.particles(this.ex, this.ey - u * 0.1, 'ui-sparkles', {
      speed: { min: 150, max: 380 }, scale: { start: 0.3, end: 0 }, lifespan: 900, emitting: false,
    }).setDepth(5);
    p.explode(24);
    await this.wait(700);
    // Une fois l'animation d'éclosion finie, il fait la fête.
    this.time.delayedCall(1700, () => dino.active && dino.react('cheer'));
    // Le bas de la coquille s'ouvre à son tour ; quand tout est retombé, on range l'œuf.
    this.time.delayedCall(600, () => egg.open());
    // Quand tout est retombé, le nid s'efface doucement.
    this.time.delayedCall(2600, () => this.tweens.add({ targets: prop.image, alpha: 0, duration: 600, onComplete: () => prop.destroy() }));
    await this.say('egg.hatched');
    // La suite (explications, prénom, âge, parent) se joue sur cette même page, puis l'accueil.
    this.introduce(setup);
  }
}
