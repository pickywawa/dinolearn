import Phaser from 'phaser';
import { isFr, lang, secondFlag, t } from '../i18n';
import { asrLanguages } from '../domain/packs';
import type { SpeechLang } from '../domain/speech';

/** Couleur du dino dite par le dino (« vert », « green »…). */
const dinoColorName = (i: number) => t(`dinocolor.${i}`, {}, DINO_COLORS[i].name);
import { FIRST_NAMES } from '../content/names';
import { itemTexture } from '../content/items';
import { app } from '../core/app';
import { ears, packInstalled, voiceSupported } from '../core/ears';
import { Music } from '../core/music';
import { Sfx } from '../core/sfx';
import { loadFrench } from '../core/voicePrep';
import { FRUITS } from '../domain/models';
import { Basket3D, BASKET_WIDTH } from '../dino3d/basket';
import { Prop3D } from '../dino3d/prop';
import { AGE_GRAMMAR, Heard, findAge, findName, nameGrammar } from '../domain/speech';
import { Dino } from '../dino/Dino';
import { DINO_COLORS } from '../dino/parts';
import { Guide } from '../ui/Guide';
import { safeArea } from '../ui/safeArea';
import { MicButton } from '../ui/MicButton';
import { firstLaunchSetup } from '../ui/pin';
import { growthFactor, unit } from '../ui/scenery';
import { BaseScene, SceneLeft } from './BaseScene';
import { WORDS } from '../core/voice';
import { iconCues } from '../ui/cues';

/**
 * La suite de l'éclosion, jouée sur la même page que l'œuf (StartScene en hérite) : le bébé
 * dino, posé sur sa motte comme à l'accueil, explique en quelques phrases : on joue, on gagne
 * des fruits, on le nourrit pour qu'il grandisse, et il y a des récompenses. Puis il demande à
 * l'enfant son prénom et son âge, à voix haute (sinon, un parent les écrit), et lui demande
 * d'aller chercher un parent : le formulaire est déjà rempli, le parent corrige si besoin et crée
 * son code. Enfin, les boutons de l'accueil apparaissent autour de lui, sans changer de décor.
 */
export abstract class HelloScene extends BaseScene {
  protected dino!: Dino;
  protected guide!: Guide;
  private shown: Phaser.GameObjects.GameObject[] = [];
  /** Le micro marche (pack de reconnaissance prêt, micro autorisé). */
  private voiceWorks = false;
  private vocab?: Set<string>;

  /** Premier lancement : après la présentation, prénom, âge, puis un parent. Sinon (nouvel enfant), juste la salutation. */
  protected setup = true;

  /** Joue la suite de l'éclosion avec le dino déjà sur sa motte. */
  protected introduce(setup: boolean) {
    this.setup = setup;
    this.shown = [];
    this.voiceWorks = false;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      ears.stop();
      Music.hush(false);
    });
    this.run(() => this.script());
  }

  /** Vers l'accueil, sans fondu : même décor, le dino garde sa place et sa taille, les boutons surgissent. */
  private async toHome() {
    const u = unit(this);
    const height = u * 0.62 * growthFactor(app.progress.dino.level);
    await new Promise<void>((resolve) => this.tweens.add({ targets: this.dino, scale: height / Dino.HEIGHT, duration: 400,
      ease: 'Sine.easeInOut', onComplete: () => resolve() }));
    app.voice.stop();
    this.scene.start('Home', { hatched: true, seamless: true });
  }

  private async script() {
    // Nouvel enfant (un frère, une sœur) : sa fiche est déjà remplie, une salutation suffit.
    if (!this.setup) {
      await this.greetSibling();
      await this.toHome();
      return;
    }
    await this.present();
    // Prénom et âge à voix haute, seulement si le dino peut entendre ; sinon, c'est le parent qui les écrit.
    this.voiceWorks = await this.voiceReady();
    const name = this.voiceWorks ? await this.askName() : undefined;
    const age = this.voiceWorks ? await this.askAge() : undefined;
    // Au tour des parents.
    this.dino.react('wave');
    await this.say('hello.parent');
    this.input.enabled = false;
    // Jeux à voix haute activés par défaut (si l'appareil sait écouter), même si le micro n'a pas servi ici.
    await firstLaunchSetup({ name, age, voice: voiceSupported() });
    // Les packs de reconnaissance déjà téléchargés (écran de chargement) servent aux jeux à voix haute.
    const ready = (await Promise.all(asrLanguages(lang(), true).map(async (l) => (await packInstalled(l as SpeechLang) ? [l as SpeechLang] : [])))).flat();
    if (ready.length) {
      app.progress.updateSettings({ voicePacks: [...new Set([...app.progress.settings.voicePacks, ...ready])] });
    }
    if (!this.alive) return;
    this.input.enabled = true;
    this.dino.react('cheer');
    await this.say('parent_code_done');
    await this.toHome();
  }

  // ---- La présentation ----

  /** Un nouvel enfant de la famille : le dino le salue par son prénom, sans toute la présentation. */
  private async greetSibling() {
    this.dino.react('wave');
    await app.voice.say([{ text: app.voice.lines.pick('hello.sibling').replace('{color}', dinoColorName(app.progress.color)), lang: lang() }]);
    if (!this.alive) return;
    this.dino.react('cheer');
    await this.wait(400);
  }

  /** L'enfant (ou le parent) a touché « Passer » : la présentation s'arrête là. */
  private skipping = false;

  /** Petit bouton discret en bas à droite, pour passer la présentation. */
  private skipButton(): Phaser.GameObjects.Container {
    const { width: W, height: H } = this.scale;
    const u = unit(this);
    const inset = safeArea(this);
    const text = this.add.text(0, 0, t('ui.skip', {}, 'Passer') + '  ›', {
      fontFamily: "'Baloo 2', Arial, sans-serif", fontSize: `${Math.round(u * 0.045)}px`, color: '#ffffff', fontStyle: 'bold',
    }).setOrigin(0.5);
    const w = text.width + u * 0.07, h = text.height + u * 0.02;
    const bg = this.add.graphics().fillStyle(0x1e2a44, 0.45).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    const button = this.add.container(W - inset.right - u * 0.04 - w / 2, H - u * 0.04 - h / 2, [bg, text])
      .setDepth(50).setAlpha(0.8).setSize(w, h).setInteractive({ useHandCursor: true });
    button.on('pointerup', () => {
      if (this.skipping) return;
      this.skipping = true;
      app.voice.stop();
      this.clearShown();
      button.destroy();
    });
    return button;
  }

  private async present() {
    const { height: H } = this.scale;
    const u = unit(this);
    const baseScale = this.dino.scale;
    this.skipping = false;
    const skip = this.skipButton();
    /** Faux dès que la présentation est passée (ou la scène quittée). */
    const go = () => this.alive && !this.skipping;
    try {
      this.dino.react('wave');
      await app.voice.say([{ text: app.voice.lines.pick('hello.1').replace('{color}', dinoColorName(app.progress.color)), lang: lang() }]);
      if (!go()) return;

      // Il vient de naître : il regarde autour de lui, tout étonné.
      this.dino.react('lookAround');
      await this.say('hello.2');
      if (!go()) return;

      // Les jeux : des bulles qui apparaissent autour du dino.
      this.dino.react('cheer');
      await this.sayWithIcons('hello.4', ['lion', 'shapes', 'letters', 'numbers', secondFlag()], H * 0.24);
      this.clearShown();
      if (!go()) return;

      // Les fruits gagnés tombent dans le panier (en 3D, comme en fin de série)…
      // Posé sur la motte, à côté du dino : les fruits sautent du panier jusqu'à sa bouche
      // (la vue 3D du panier est large pour qu'ils restent dedans tout le trajet).
      const size = u * 0.21;
      const prop = new Prop3D(this, this.dino.x + u * 0.29, this.dino.y, { unitPx: size / BASKET_WIDTH, width: 7, height: 5, below: 0.3 });
      prop.image.setDepth(10);
      const basket = new Basket3D(prop.stage.scene);
      basket.appear();
      prop.onUpdate = (dt) => basket.update(dt);
      this.shown.push(prop.image);
      const foods = FRUITS.slice(0, 5);
      foods.forEach((food, i) => basket.drop(food, i, 0.3 + i * 0.15));
      // Un seul « pop », quand le premier fruit arrive.
      this.time.delayedCall(700, () => Sfx.play('pop'));
      await this.say('hello.5');
      if (!go()) return;

      // … puis le dino les avale à la file (une seule mastication, un seul bruit) et grandit.
      const mouth = this.dino.mouthWorldPoint();
      const target = prop.pointAt(mouth.x, mouth.y, 0.3);
      Sfx.play('chomp');
      this.dino.react('eat');
      for (let i = 0; i < foods.length; i++) {
        basket.take(i, target, 0.26);
        await this.wait(260);
        if (!go()) return;
      }
      void this.say('hello.6');
      await this.wait(600);
      Sfx.play('levelUp');
      this.dino.react('levelUp');
      this.tweens.add({ targets: this.dino, scale: baseScale * 1.25, duration: 900, ease: 'Back.easeOut' });
      await this.waitForVoice();
      this.clearShown();
      if (!go()) return;

      // Les récompenses.
      this.dino.react('spin');
      await this.sayWithIcons('hello.7', ['ui-gift', 'ui-star', 'ui-envelope'], H * 0.24);
      this.clearShown();
      if (!go()) return;

      // « Mon Dino » : l'habiller.
      this.dino.react('happy');
      this.popIcons(['ui-mydino', itemTexture('crown'), itemTexture('glasses'), itemTexture('cape-red')], H * 0.24);
      await this.say('hello.9');
      this.clearShown();
      if (!go()) return;

      // Se tromper, ce n'est pas grave.
      this.dino.react('nodYes');
      await this.say('hello.10');
      if (!go()) return;

      this.dino.react('cheer');
      await this.say('hello.8');
    } finally {
      if (skip.active) skip.destroy();
      this.tweens.add({ targets: this.dino, scale: baseScale, duration: 600 });
    }
  }

  /** Attend que le dino ait fini de parler. */
  private async waitForVoice() {
    while (app.voice.talking) await this.wait(100);
    await this.wait(200);
  }

  /**
   * Dit une réplique qui énumère des choses (« les animaux, les formes, les lettres… ») et fait
   * apparaître chaque image au moment où le dino en parle : la voix signale chaque mot, on compte.
   */
  private async sayWithIcons(group: string, keys: string[], y: number) {
    const text = app.voice.lines.pick(group);
    const cues = iconCues(text, keys.length);
    const pop = this.popIcons(keys, y);
    let word = 0;
    let shown = 0;
    const showUpTo = (n: number) => { while (shown < Math.min(n, keys.length)) pop(shown++); };
    const stop = app.voice.onBoundary(() => {
      word++;
      showUpTo(cues.filter((c) => c < word).length);
    });
    // Voix sans repère de mots (certains téléphones) : on se cale sur une durée estimée.
    const fallback = this.time.delayedCall(1500, () => {
      if (word > 0) return;
      const total = (text.match(WORDS) ?? []).length || 1;
      cues.forEach((c, i) => this.time.delayedCall(Math.max(0, (c / total) * text.length * 70 - 1500), () => showUpTo(i + 1)));
    });
    try {
      // Le texte exact dont on a compté les mots (pas une autre variante tirée au hasard).
      await app.voice.say([{ text, lang: lang() }]);
    } finally {
      stop();
      fallback.remove();
      showUpTo(keys.length);
    }
    if (!this.alive) throw new SceneLeft();
  }

  /** Prépare les images (cachées) ; renvoie la fonction qui fait apparaître l'image `i`. */
  private popIcons(keys: string[], y: number) {
    const { width: W } = this.scale;
    const u = unit(this);
    const step = Math.min(W * 0.9 / keys.length, u * 0.2);
    const icons = keys.map((key, i) => {
      const x = W / 2 + (i - (keys.length - 1) / 2) * step;
      const disc = this.add.circle(x, y, step * 0.42, 0xffffff, 0.9).setStrokeStyle(4, 0xffd23f).setScale(0);
      const img = this.add.image(x, y, key);
      const scale = (step * 0.6) / Math.max(img.width, img.height);
      img.setScale(0);
      this.shown.push(disc, img);
      return { disc, img, scale };
    });
    return (i: number) => {
      const { disc, img, scale } = icons[i];
      if (!img.active) return;
      Sfx.play('pop');
      this.tweens.add({ targets: disc, scale: 1, duration: 400, ease: 'Back.easeOut' });
      this.tweens.add({ targets: img, scale, duration: 400, ease: 'Back.easeOut' });
      this.tweens.add({ targets: img, angle: { from: -6, to: 6 }, duration: 700, yoyo: true, repeat: -1 });
    };
  }

  private clearShown() {
    const objects = this.shown;
    this.shown = [];
    this.tweens.add({ targets: objects, alpha: 0, duration: 300, onComplete: () => objects.forEach((o) => o.destroy()) });
  }

  // ---- Le prénom et l'âge, à voix haute ----

  /** Le pack français (téléchargé dès l'ouverture du jeu) est-il prêt ? On l'attend un peu. */
  private async voiceReady(): Promise<boolean> {
    // Prénom et âge à la voix : seulement en français (prénoms et nombres reconnus) ; ailleurs, la fiche des parents.
    if (!voiceSupported() || !isFr()) return false;
    const loading = loadFrench();
    let ready = await Promise.race([loading, this.wait(600).then(() => undefined)]);
    if (ready === undefined) {
      await this.say('voice.loading');
      // Le pack se télécharge depuis l'ouverture du jeu : on lui laisse le temps de finir.
      ready = await Promise.race([loading, this.wait(30000).then(() => false)]);
    }
    if (ready) this.vocab = await ears.vocab('fr');
    return ready;
  }

  /**
   * Le gros micro apparaît et s'allume tout seul : l'enfant n'a qu'à parler. Renvoie ce que
   * le dino a entendu, ou null si le micro ne marche pas (refusé, en panne).
   */
  private async listen(grammar: string[], decisive: (h: Heard) => boolean): Promise<Heard | null> {
    const { width: W, height: H } = this.scale;
    const u = unit(this);
    const mic = new MicButton(this, W / 2, H * 0.3, u * 0.12);
    app.voice.stop();
    ears.wake();
    // Le temps que le micro apparaisse, puis on écoute.
    await this.wait(450);
    try {
      Music.hush(true);
      mic.setMode('listening');
      return await ears.listen('fr', grammar, { maxMs: 6000, onLevel: (l) => mic.active && mic.setLevel(l), decisive });
    } catch {
      return null;
    } finally {
      Music.hush(false);
      mic.destroy();
    }
  }

  private async askName(): Promise<string | undefined> {
    this.dino.react('happy');
    await this.say('hello.name');
    await this.say('hello.mic_allow');
    const grammar = nameGrammar(FIRST_NAMES, this.vocab);
    for (let attempt = 0; attempt < 2; attempt++) {
      const heard = await this.listen(grammar, (h) => !!findName(h, FIRST_NAMES));
      if (!heard) {
        this.voiceWorks = false;
        await this.say('hello.name_later');
        return undefined;
      }
      const name = findName(heard, FIRST_NAMES);
      if (name) {
        app.progress.name = name;
        this.dino.react('cheer');
        await this.say('hello.name_ok');
        return name;
      }
      this.dino.react('think');
      await this.say(attempt === 0 ? 'hello.name_again' : 'hello.name_later');
    }
    return undefined;
  }

  /** L'âge à voix haute ; pas compris, le parent l'écrira dans la fiche. */
  private async askAge(): Promise<number | undefined> {
    if (!this.voiceWorks) return undefined;
    this.dino.react('happy');
    await this.say('hello.age');
    const grammar = AGE_GRAMMAR.filter((w) => w === '[unk]' || !this.vocab || this.vocab.has(w));
    for (let attempt = 0; attempt < 2; attempt++) {
      const heard = await this.listen(grammar, (h) => findAge(h) !== undefined);
      if (!heard) return undefined;
      const said = findAge(heard);
      if (said !== undefined) {
        const age = Phaser.Math.Clamp(said, 3, 7);
        this.dino.react('cheer');
        await this.say(`age.${age}`);
        return age;
      }
      this.dino.react('think');
      if (attempt === 0) await this.say('hello.age_again');
    }
    await this.say('hello.age_later');
    return undefined;
  }
}

