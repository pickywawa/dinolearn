import Phaser from 'phaser';
import { app, playableGames, voiceAvailable } from '../core/app';
import { Choice, Script, ShapeCard, Show, gameById } from '../content/games';
import { Speech } from '../content/content';
import { ears, packInstalled } from '../core/ears';
import { Music } from '../core/music';
import { Series, TapOutcome, sceneOf, startWithCards } from '../core/series';
import { Sfx } from '../core/sfx';
import { BALANCE } from '../domain/balance';
import { foodImage } from '../domain/models';
import { Heard, Verdict, canRecognize, grammarFor, judge } from '../domain/speech';
import { Dino, SUCCESS_REACTIONS } from '../dino/Dino';
import { Guide } from '../ui/Guide';
import { MicButton } from '../ui/MicButton';
import { goTo, exitButton, isPortrait, unit } from '../ui/scenery';
import { drawBackdrop } from '../ui/backdrop';
import { card } from '../ui/kit';
import { BaseScene } from './BaseScene';
import { lang, t } from '../i18n';
import { CURRENCIES, isNote, moneyLabel } from '../domain/currencies';
import { langInfo } from '../domain/langs';

interface Card {
  choice: Choice;
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  size: number;
}

type Phase = 'loading' | 'intro' | 'asking' | 'listening' | 'feedback' | 'done';

/**
 * Gabarit commun à tous les jeux : la consigne est dite, l'enfant touche la
 * bonne réponse parmi 2 à 4 cartes (images, nombres, tas de fruits).
 * En mode « tout mélangé », chaque question vient d'un jeu différent.
 * Toucher le dino fait répéter la consigne ; des indices aident quand c'est difficile.
 * Jeux à voix haute : un gros bouton micro remplace les cartes ; si le dino
 * n'entend pas l'enfant (ou après deux erreurs), les cartes reviennent.
 */
/** Après une erreur, on peut retoucher une carte au bout de ce délai (pas besoin d'attendre la fin de l'indice). */
const WRONG_LOCK_MS = 350;

export class GameScene extends BaseScene {
  private series!: Series;
  private dino!: Dino;
  private guide!: Guide;
  private cards: Card[] = [];
  private steps: Phaser.GameObjects.Image[] = [];
  private stepBar?: Phaser.GameObjects.Container;
  private phase: Phase = 'loading';
  private tutorial = false;
  private replayExplained = false;
  private shown: Phaser.GameObjects.GameObject[] = [];
  /** Objets comptés (ils sautent pendant que le dino compte). */
  private counted: Phaser.GameObjects.Image[] = [];
  private mixed = false;
  /** Série reprise après une question de memory ou de tracé (série de la planète). */
  private resumed = false;
  /** Change à chaque toucher : ce que le dino disait pour un toucher précédent s'arrête. */
  private feedbackToken = 0;
  /** Langues dont le pack de reconnaissance est prêt. */
  private langs = new Set<string>();
  private hintsGiven = 0;
  /** Temps de jeu pas encore enregistré (pour la limite quotidienne des parents). */
  private playMs = 0;
  /** Jeu à voix haute : le micro est utilisable pendant cette série. */
  private voiceOn = false;
  /** Question en cours passée aux cartes (micro qui n'entend pas, ou deux erreurs). */
  private cardMode = false;
  private voiceMisses = 0;
  private onlyUnheard = true;
  /** Questions de suite où le micro n'a rien entendu : à 3, on joue au doigt jusqu'à la fin. */
  private unheardInARow = 0;
  private mic?: MicButton;
  /** Où sont les cartes (la bonne réponse y apparaît quand elle est dite à voix haute). */
  private answerSpot = { x: 0, y: 0, size: 0 };
  private vocabs = new Map<string, Set<string> | undefined>();

  constructor() {
    super('Game');
  }

  update(_time: number, delta: number) {
    this.playMs += Math.min(delta, 1000);
    if (this.playMs >= 10_000) this.savePlayTime();
  }

  private savePlayTime() {
    if (this.playMs > 0) app.progress.addPlayTime(this.playMs);
    this.playMs = 0;
  }

  create(data: { gameId?: string; mixed?: boolean; series?: Series }) {
    // Les jeux de tracé et le memory ont leur propre scène.
    if (!data.series && data.gameId && gameById(data.gameId).trace) {
      this.scene.start('Trace', data);
      return;
    }
    if (!data.series && data.gameId && gameById(data.gameId).memory) {
      this.scene.start('Memory', data);
      return;
    }
    if (!data.series && data.gameId && gameById(data.gameId).code) {
      this.scene.start('Code', data);
      return;
    }
    if (!data.series && data.gameId && gameById(data.gameId).sudoku) {
      this.scene.start('Sudoku', data);
      return;
    }
    if (!data.series && data.gameId && gameById(data.gameId).cake) {
      this.scene.start('Cake', data);
      return;
    }
    this.initBase();
    this.playMs = 0;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.savePlayTime());
    // Série de la planète : tous les jeux (questions, memory, tracés, jeux à voix haute) se mélangent.
    // Une série partagée revient ici après une question de memory ou de tracé.
    this.resumed = !!data.series;
    this.mixed = this.resumed || !!data.mixed || !data.gameId;
    const games = this.mixed ? playableGames() : [gameById(data.gameId!)];
    // L'île, en version adoucie : les cartes restent bien lisibles.
    drawBackdrop(this, 'jungle');

    const { width: W, height: H } = this.scale;
    const u = unit(this);
    this.phase = 'loading';
    this.cards = [];
    this.replayExplained = false;
    this.shown = [];
    if (data.series) this.series = data.series;
    else {
      this.series = new Series(this.mixed ? games : games[0], app.progress, app.rng);
      if (this.mixed) startWithCards(this.series);
    }
    // Garde-fou : une question qui n'est pas à cartes (programmation, sudoku, gâteau, memory, tracé) ne s'affiche
    // jamais ici (on n'y verrait qu'un cadre blanc vide) : on ouvre la scène qui la joue.
    const owner = sceneOf(this.series.current.game);
    if (owner !== 'Game') {
      this.scene.start(owner, { series: this.series });
      return;
    }
    const lang = this.mixed ? undefined : games[0].voice;
    // Langues des questions à voix haute de la série (micro autorisé et pack téléchargé).
    const langs = [...new Set(this.series.items.filter((i) => i.game.voice && voiceAvailable(i.game)).map((i) => i.game.voice!))];
    this.voiceOn = langs.length > 0;
    this.unheardInARow = 0;
    this.mic = undefined;
    this.vocabs = new Map();
    this.langs = new Set();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      ears.stop();
      Music.hush(false);
    });
    this.tutorial = !this.resumed && !this.voiceOn && !lang && !app.progress.seenTutorial && this.series.items.length > 1;

    exitButton(this, () => this.series.abandon());
    this.drawSteps();

    this.dino = new Dino(this, W * 0.115, H * 0.985, u * 0.44);
    // Toucher le dino : il répète la consigne.
    const zone = this.add.zone(0, -Dino.HEIGHT / 2, 320, Dino.HEIGHT).setInteractive();
    this.dino.add(zone);
    zone.on('pointerup', () => this.repeatPrompt());
    this.guide = new Guide(this, u * 0.16);

    // Images de la série chargées à la demande (pas embarquées dans le code).
    let toLoad = 0;
    const keys = new Set(this.series.items.flatMap((i) => [
      ...i.choices.flatMap((c) => [c.image, c.repeat?.image]), ...showImages(i.show),
    ]));
    for (const key of keys) {
      if (key && !this.textures.exists(key)) {
        this.load.svg(key, `img/${key}.svg`, { width: 256, height: 256 });
        toLoad++;
      }
    }
    // Jeu à voix haute : le pack doit être dans le navigateur (sinon, on joue au doigt).
    const voiceReady = Promise.all(langs.map(async (l) => {
      if (!await packInstalled(l)) return;
      this.langs.add(l);
      this.vocabs.set(l, await ears.vocab(l));
    })).then(() => {
      this.voiceOn = this.langs.size > 0;
      const first = this.series.items.find((i) => i.say && this.langs.has(i.say.lang))?.say?.lang;
      if (first) void ears.load(first).catch(() => undefined);
    });
    const images = new Promise<void>((resolve) => {
      if (toLoad === 0) resolve();
      else {
        this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.load.start();
      }
    });
    void Promise.all([images, voiceReady]).then(() => {
      if (this.alive) this.run(() => this.intro());
    });
  }

  // ---- Déroulé ----

  private async intro() {
    this.phase = 'intro';
    // Retour d'une question de memory ou de tracé : on enchaîne directement.
    if (this.resumed) {
      this.resetVoice();
      this.showCards();
      this.ask();
      return;
    }
    const allReview = this.series.items.every((i) => i.isReview);
    this.resetVoice();
    this.showCards();
    if (allReview) await this.say('review');
    await this.say(this.mixed ? 'intro.MIX' : this.series.current.game.introLine);
    if (this.tutorial) await this.playTutorial();
    this.ask();
  }

  /** Première partie : le dino montre comment faire sur la 1re question. */
  private async playTutorial() {
    await this.say('tutorial');
    await app.voice.say(this.series.current.prompt);
    const card = this.cardOf(this.series.current.answer.id)!;
    this.dino.pointAt(card.container.x, card.container.y);
    this.guide.tap(card.container);
    await this.wait(1600);
    this.guide.hide();
    this.celebrateCard(card);
    Sfx.play('correct');
    this.dino.react('happy');
    await this.reinforce();
    if (!this.alive) return;
    app.progress.markTutorialSeen();
    this.series.skipCurrent();
    this.steps.forEach((step) => step.destroy());
    this.drawSteps();
    this.showCards();
    await this.say('tutorial_your_turn');
  }

  private ask() {
    this.phase = 'asking';
    this.hintsGiven = 0;
    const item = this.series.current;
    this.run(async () => {
      // Petites annonces : la moitié, la dernière question (pas à chaque fois).
      const { index, items } = this.series;
      if (index > 0 && index === items.length - 1) await this.say('last_question');
      else if (index > 0 && index === Math.floor(items.length / 2) && app.rng() < 0.6) await this.say('halfway');
      // Révision d'une question ratée un autre jour.
      if (item.due && app.rng() < 0.6) await this.say('review_due');
      // Mode mélangé : le dino annonce le jeu quand il change.
      if (this.mixed && this.series.gameChanged) await this.say(item.game.shortLine);
      // Le dino pose la question en réfléchissant (avec son « ? »).
      this.dino.react('think');
      await app.voice.say(this.currentPrompt());
      // Si ce jeu est difficile en ce moment, un indice tout de suite.
      if (this.struggling() && this.phase === 'asking') await this.giveHint();
      // À voix haute : le micro s'allume tout seul après la question (les premières fois, le dino dit « à toi, parle ! »).
      if (this.voiceActive() && this.phase === 'asking') {
        if (index < 2) await this.say('voice.tap_mic');
        if (this.phase === 'asking') this.onMic();
        return;
      }
      // Les relances ne commencent qu'une fois la consigne finie (une histoire peut être longue).
      if (this.phase === 'asking') this.armReminders();
    });
  }

  /** Pour relancer ou après une erreur : la question seule (sans toute l'histoire). */
  private shortPrompt(): Speech[] {
    const item = this.series.current;
    return this.voiceActive() || !item.repeat ? this.currentPrompt() : item.repeat;
  }

  // ---- Jeux à voix haute ----

  /** Consigne de la question : celle des cartes si on y est passé. */
  private currentPrompt(): Speech[] {
    const item = this.series.current;
    return this.voiceActive() || !item.say ? item.prompt : item.fallback?.prompt ?? item.prompt;
  }

  /** Vrai si l'enfant répond à cette question avec sa voix (et pas au doigt). */
  private voiceActive(): boolean {
    return this.voiceOn && !this.cardMode && !!this.series.current.say;
  }

  /** Nouvelle question : on repart avec le micro (sauf si le modèle ne connaît pas la réponse). */
  private resetVoice() {
    const say = this.series.current.say;
    this.voiceMisses = 0;
    this.onlyUnheard = true;
    this.cardMode = !say || !this.langs.has(say.lang) || !canRecognize(say, this.vocabs.get(say.lang));
  }

  /** Le micro s'allume (tout seul après la question, ou au toucher) : le dino écoute, puis corrige. */
  private onMic() {
    const mic = this.mic;
    const target = this.series.current.say;
    if (this.phase !== 'asking' || !mic || !target) return;
    this.phase = 'listening';
    this.clearIdle();
    this.guide.hide();
    app.voice.stop();
    // Dans le geste de l'enfant : iOS n'autorise le son qu'ainsi.
    ears.wake();
    this.run(async () => {
      let heard: Heard;
      try {
        mic.setMode('loading');
        const loading = ears.load(target.lang);
        const ready = await Promise.race([loading.then(() => true), this.wait(600).then(() => false)]);
        if (!ready) await this.say('voice.loading');
        await loading;
        if (!this.alive) return;
        // Pas de musique pendant l'écoute : le micro l'entendrait.
        Music.hush(true);
        mic.setMode('listening');
        this.dino.react('think');
        heard = await ears.listen(target.lang, grammarFor(target, this.vocabs.get(target.lang)), {
          maxMs: 6000,
          onLevel: (level) => mic.active && mic.setLevel(level),
          decisive: (h) => judge(h, target).kind !== 'unheard',
        });
      } catch (e) {
        // Micro refusé ou moteur en panne : on joue au doigt jusqu'à la fin.
        if (!this.alive) return;
        console.warn('Micro indisponible', e);
        this.voiceOn = false;
        Music.hush(false);
        await this.say('voice.no_mic');
        await this.toCards(false);
        return;
      } finally {
        Music.hush(false);
      }
      if (!this.alive) return;
      mic.setMode('idle');
      this.onHeard(judge(heard, target));
    });
  }

  private onHeard(verdict: Verdict) {
    const item = this.series.current;
    if (verdict.kind === 'correct') {
      const outcome = this.series.tap(item.answer);
      if (outcome.kind !== 'correct') return;
      this.unheardInARow = 0;
      this.succeed(outcome, this.revealAnswer());
      return;
    }
    this.phase = 'feedback';
    this.voiceMisses++;
    if (verdict.kind === 'wrong') {
      // Une vraie mauvaise réponse compte comme une erreur ; un « pas entendu » ne compte pas.
      this.onlyUnheard = false;
      this.series.tap({ id: `miss-${this.series.wrongAttempts}` });
      Sfx.play('wrong');
      this.dino.react('oops');
    } else {
      this.dino.react('think');
    }
    this.run(async () => {
      if (verdict.kind === 'wrong') await app.voice.say([{ text: t('voice.heard', { word: verdict.heard }, 'J\'ai entendu : {word}.'), lang: lang(), pauseAfter: 300 }]);
      if (this.voiceMisses >= 2) {
        if (this.onlyUnheard && ++this.unheardInARow >= 3) {
          this.voiceOn = false;
          await this.say('voice.give_up');
        }
        await this.toCards(this.voiceOn);
        return;
      }
      if (verdict.kind === 'wrong') {
        await this.say('voice.wrong');
        // Un coup de pouce avant le deuxième essai : répéter après le dino, ou un indice.
        if (item.repeatAfterMe) await app.voice.say(item.repeatAfterMe);
        else await this.giveHint();
      } else {
        await this.say('voice.unheard');
      }
      this.phase = 'asking';
      // Deuxième essai : le micro se rallume tout seul.
      this.onMic();
    });
  }

  /** Le micro n'a pas suffi : l'enfant répond en touchant une carte. */
  private async toCards(announce: boolean) {
    this.cardMode = true;
    if (announce) await this.say('voice.cards');
    this.showCards();
    await app.voice.say(this.currentPrompt());
    this.phase = 'asking';
    this.armReminders();
  }

  /** Bonne réponse dite à voix haute : sa carte apparaît à la place du micro. */
  private revealAnswer(): Card {
    this.mic?.destroy();
    this.mic = undefined;
    const { x, y, size } = this.answerSpot;
    const card = this.makeCard(this.series.current.answer, x, y, size, 0);
    this.cards.push(card);
    return card;
  }

  /** Vrai si l'enfant rate souvent ce jeu ces derniers temps. */
  private struggling(): boolean {
    const recent = app.progress.answers({ gameId: this.series.current.game.id }).slice(0, 8);
    return recent.length >= 4 && recent.filter((a) => a.firstTrySuccess).length / recent.length < 0.5;
  }

  /** Dit l'indice suivant de la question, s'il en reste un. */
  private async giveHint(): Promise<boolean> {
    const hint = this.series.current.hints[this.hintsGiven];
    if (!hint) return false;
    this.hintsGiven++;
    this.dino.react('think');
    await app.voice.say([hint]);
    return true;
  }

  private repeatPrompt() {
    if (this.phase !== 'asking') return;
    // C'est appris : on n'invitera plus à toucher le dino.
    app.progress.markDinoTouched();
    this.guide.hide();
    this.dino.react('think');
    void app.voice.say(this.currentPrompt());
    this.armReminders();
  }

  /**
   * Renforcement après la bonne réponse ; pour « Combien ? », les bons fruits sautent un par un.
   * `quick` (trouvé du premier coup) : la version courte si le jeu en a une (pas besoin de recompter).
   */
  private async reinforce(quick = false) {
    const item = this.series.current;
    if (quick && item.reinforceQuick) {
      await app.voice.say(item.reinforceQuick);
      return;
    }
    this.counted.forEach((obj, i) => this.tweens.add({
      targets: obj, y: '-=18', duration: 160, yoyo: true, delay: 300 + i * 520,
    }));
    await app.voice.say(item.reinforce);
  }

  /** Relances : le dino répète (et rappelle qu'on peut le toucher), puis la main fait le tour des cartes. */
  private armReminders() {
    if (this.voiceActive()) {
      // Voix haute : le dino répète, et la main montre le micro.
      this.armIdle([[BALANCE.idleReminderMs, () => {
        if (this.phase !== 'asking') return;
        this.run(async () => {
          this.dino.react('think');
          await app.voice.say(this.shortPrompt());
          // Le micro se rallume tout seul.
          if (this.phase === 'asking' && this.mic) this.onMic();
        });
      }]]);
      return;
    }
    this.armIdle([
      [BALANCE.idleReminderMs, () => {
        if (this.phase !== 'asking') return;
        this.run(async () => {
          this.dino.react('think');
          await this.say('idle');
          if (this.phase !== 'asking') return;
          await app.voice.say(this.shortPrompt());
          // L'enfant hésite : un indice.
          if (this.phase === 'asking') await this.giveHint();
          // Tant que l'enfant n'a jamais touché le dino, on le lui propose à chaque hésitation
          // (sinon une seule fois par série).
          if ((!this.replayExplained || !app.progress.dinoTouched) && this.phase === 'asking') {
            this.replayExplained = true;
            this.dino.react('happy');
            this.guide.tap({ x: this.dino.x, y: this.dino.y - this.dino.scale * Dino.HEIGHT * 0.6 });
            await this.say('touch_me');
            this.guide.hide();
          }
        });
      }],
      [BALANCE.idlePointMs, () => {
        if (this.phase !== 'asking') return;
        const open = this.cards.filter((c) => !this.series.disabled.has(c.choice.id));
        this.guide.tour(open.map((c) => c.container), 900);
        this.time.delayedCall(900 * open.length + 600, () => this.phase === 'asking' && this.guide.hide());
      }],
    ]);
  }

  private onTap(card: Card) {
    if (this.phase !== 'asking') return;
    const outcome = this.series.tap(card.choice);
    if (outcome.kind === 'ignored') return;
    // Un nouveau toucher coupe ce que le dino disait après l'erreur précédente.
    const token = ++this.feedbackToken;
    app.voice.stop();
    this.clearIdle();
    this.guide.hide();
    this.phase = 'feedback';

    if (outcome.kind === 'wrong') {
      Sfx.play('wrong');
      this.dimCard(card);
      this.dino.react(app.rng() < 0.5 ? 'oops' : 'sad');
      // On peut retoucher une carte presque tout de suite, sans attendre que le dino ait fini de parler.
      this.time.delayedCall(WRONG_LOCK_MS, () => {
        if (token === this.feedbackToken && this.phase === 'feedback') this.phase = 'asking';
      });
      const current = () => token === this.feedbackToken;
      this.run(async () => {
        if (outcome.hint) {
          // Dernier recours : la bonne carte brille et le dino la montre.
          const good = this.cardOf(this.series.current.answer.id)!;
          this.glowCard(good);
          this.dino.pointAt(good.container.x, good.container.y);
          this.guide.tap(good.container);
          await this.giveHint();
          if (!current()) return;
          await this.say('hint');
        } else {
          // Après une erreur : un indice parlé plutôt que la réponse.
          await this.say('wrong');
          if (!current()) return;
          await this.giveHint();
        }
        if (!current()) return;
        await app.voice.say(this.shortPrompt());
        if (!current()) return;
        if (this.phase === 'feedback') this.phase = 'asking';
        this.armReminders();
      });
      return;
    }

    this.succeed(outcome, card);
  }

  /** Bonne réponse (touchée ou dite) : bravo, puis question suivante. */
  private succeed(outcome: Extract<TapOutcome, { kind: 'correct' }>, card: Card) {
    this.clearIdle();
    this.guide.hide();
    this.phase = 'feedback';
    Sfx.play('correct');
    this.celebrateCard(card);
    this.updateSteps(true);
    this.dino.react(outcome.streak === 5 ? 'celebrate' : outcome.streak === 3 ? 'cheer' : Phaser.Math.RND.pick(SUCCESS_REACTIONS));
    this.run(async () => {
      if (outcome.streak === 3) await this.say('streak');
      else if (outcome.streak === 5) await this.say('streak5');
      else if (!outcome.firstTry) await this.say('correct_after_try');
      else if (app.rng() < 0.35) await this.say('correct');
      await this.reinforce(outcome.firstTry);
      if (!this.alive) return;
      await this.wait(250);
      this.series.next();
      if (this.series.finished) {
        this.phase = 'done';
        goTo(this, 'End', { result: this.series.result, mixed: this.mixed });
      } else if (sceneOf(this.series.current.game) !== 'Game') {
        // Série de la planète : la question suivante est un memory ou un tracé.
        this.phase = 'done';
        goTo(this, sceneOf(this.series.current.game), { series: this.series });
      } else {
        this.resetVoice();
        this.showCards();
        this.ask();
      }
    });
  }

  // ---- Affichage ----

  /** Barre de progression : un fruit différent par question, gagné au premier essai. */
  private drawSteps() {
    const { width: W } = this.scale;
    const u = unit(this);
    const size = u * 0.056;
    const n = this.series.items.length;
    const gap = size * 1.12;
    // Les fruits à gagner, posés sur une pastille blanche (barre de progression).
    const bar = card(this, W / 2, u * 0.1, gap * n + size * 0.6, size * 1.45, '#ffffff', '#dfe8f3');
    this.steps = this.series.items.map((item, i) => {
      const step = this.add.image(W / 2 + (i - (n - 1) / 2) * gap, u * 0.098, foodImage(item.fruit));
      return step.setScale(size / step.width);
    });
    this.stepBar?.destroy();
    this.stepBar = bar;
    this.updateSteps(false);
  }

  /** Fruits gagnés en couleur, à gagner en silhouette blanche, perdus en silhouette pâle. */
  private updateSteps(celebrate: boolean) {
    this.series.items.forEach((item, i) => {
      const step = this.steps[i];
      if (!step) return;
      if (item.firstTry === undefined) step.setTintFill(0x8fa6c4).setAlpha(0.75);
      else if (item.firstTry) step.clearTint().setAlpha(1);
      else step.setTintFill(0xc9d1dc).setAlpha(0.4);
    });
    const won = this.steps[this.series.index];
    if (!celebrate || !won || !this.series.current.firstTry) return;
    Sfx.play('star');
    this.tweens.add({ targets: won, scale: won.scale * 1.7, duration: 220, yoyo: true, ease: 'Back.easeOut' });
    const p = this.add.particles(won.x, won.y, 'ui-sparkles', {
      speed: { min: 60, max: 160 }, scale: { start: 0.12, end: 0 }, lifespan: 500, emitting: false,
    });
    p.explode(8);
    this.time.delayedCall(700, () => p.destroy());
  }

  private cardOf(id: string) {
    return this.cards.find((c) => c.choice.id === id);
  }

  private showCards() {
    this.cards.forEach((c) => c.container.destroy());
    this.cards = [];
    this.shown.forEach((o) => o.destroy());
    this.shown = [];
    this.counted = [];
    this.mic = undefined;
    const item = this.series.current;
    const voice = this.voiceActive();
    // Voix haute sans image à nommer (devinettes) : un « ? » (l'emblème du jeu laissait croire que c'était la réponse) ; aux cartes, l'image qui donnerait la réponse est cachée.
    const show: Show | undefined = this.cardMode && item.fallback?.hideShow
      ? undefined
      : item.show ?? (voice ? { kind: 'sequence', images: [null] } : undefined);
    const { width: W, height: H } = this.scale;
    const portrait = isPortrait(this);
    let top = H * (portrait ? 0.17 : 0.2);
    let left = portrait ? W * 0.05 : W * 0.22;
    if (show) {
      // Zone des objets à compter : en haut (portrait) ou à gauche (paysage).
      const area = portrait
        ? { x: W * 0.05, y: H * 0.14, w: W * 0.9, h: H * 0.28 }
        : { x: W * 0.2, y: H * 0.17, w: W * 0.36, h: H * 0.68 };
      this.drawShow(show, area);
      if (portrait) top = H * 0.44;
      else left = W * 0.6;
    }
    const bottom = H * (portrait ? 0.76 : 0.84);
    const right = W * 0.95;
    if (voice) {
      // Le gros micro à la place des cartes.
      const x = (left + right) / 2;
      const y = (top + bottom) / 2;
      this.answerSpot = { x, y, size: Math.min(right - left, bottom - top, Math.min(W, H) * 0.42) * 0.8 };
      this.mic = new MicButton(this, x, y, Math.min(W, H) * 0.13);
      this.shown.push(this.mic);
      return;
    }
    const n = item.choices.length;
    // 6 cartes (niveau CP) : 3 par ligne.
    const perRow = n > 4 ? 3 : portrait || show ? 2 : n;
    const rows = Math.ceil(n / perRow);
    const gap = Math.min(W, H) * 0.04;
    const size = Math.min(
      (right - left - gap * (perRow - 1)) / perRow,
      (bottom - top - gap * (rows - 1)) / rows,
      Math.min(W, H) * 0.42,
    );
    const gridH = rows * size + (rows - 1) * gap;
    item.choices.forEach((choice, i) => {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, n - row * perRow);
      const rowW = inRow * size + (inRow - 1) * gap;
      const x = (left + right) / 2 - rowW / 2 + (i % perRow) * (size + gap) + size / 2;
      const y = (top + bottom) / 2 - gridH / 2 + row * (size + gap) + size / 2;
      this.cards.push(this.makeCard(choice, x, y, size, i));
    });
  }

  /** Ce qui est montré au-dessus des réponses, dans un cadre. */
  private drawShow(show: Show, area: { x: number; y: number; w: number; h: number }) {
    const frame = this.add.graphics();
    frame.fillStyle(0x1e2846, 0.14).fillRoundedRect(area.x + 3, area.y + 8, area.w, area.h, 28);
    frame.fillStyle(0xfffaf0, 0.96).fillRoundedRect(area.x, area.y, area.w, area.h, 28);
    frame.lineStyle(6, this.series.current.game.color, 1).strokeRoundedRect(area.x, area.y, area.w, area.h, 28);
    this.shown.push(frame);
    this.counted = [];
    const pop = (img: Phaser.GameObjects.Image, size: number, i: number) => {
      const scale = size / Math.max(img.width, img.height);
      img.setScale(0);
      this.tweens.add({ targets: img, scale, duration: 300, delay: i * 70, ease: 'Back.easeOut' });
      this.shown.push(img);
    };

    if (show.kind === 'silhouette') {
      // L'ombre : l'image en noir, qui flotte doucement.
      const img = this.add.image(area.x + area.w / 2, area.y + area.h / 2, show.image).setTintFill(0x1e2235);
      pop(img, Math.min(area.w, area.h) * 0.8, 0);
      this.tweens.add({ targets: img, y: '-=8', duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      return;
    }

    if (show.kind === 'sequence') {
      // La suite sur une ou deux lignes, avec un « ? » qui clignote à la fin.
      const n = show.images.length;
      const perRow = n > 7 ? Math.ceil(n / 2) : n;
      const rows = Math.ceil(n / perRow);
      const cell = Math.min(area.w / perRow, area.h / rows);
      show.images.forEach((key, i) => {
        const r = Math.floor(i / perRow);
        const inRow = Math.min(perRow, n - r * perRow);
        const x = area.x + area.w / 2 + ((i % perRow) - (inRow - 1) / 2) * cell;
        const y = area.y + area.h / 2 + (r - (rows - 1) / 2) * cell;
        if (key) {
          pop(this.add.image(x, y, key), cell * 0.78, i);
        } else {
          const mark = this.add.text(x, y, '?', {
            fontFamily: "'Baloo 2', Arial Rounded MT Bold, Arial, sans-serif", fontSize: `${Math.round(cell * 0.7)}px`,
            color: '#d9467a', fontStyle: 'bold',
          }).setOrigin(0.5);
          this.tweens.add({ targets: mark, scale: 1.2, duration: 500, yoyo: true, repeat: -1 });
          this.shown.push(mark);
        }
      });
      return;
    }

    if (show.kind === 'image') {
      // Le mot dont on cherche la rime ou le début.
      const img = this.add.image(area.x + area.w / 2, area.y + area.h / 2, show.image);
      pop(img, Math.min(area.w, area.h) * 0.78, 0);
      this.tweens.add({ targets: img, angle: { from: -4, to: 4 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      return;
    }

    if (show.kind === 'numbers') {
      // Suite de nombres écrits, avec un « ? » qui clignote à la fin.
      const n = show.items.length;
      const cell = Math.min(area.w / n, area.h * 0.8);
      show.items.forEach((value, i) => {
        const x = area.x + area.w / 2 + (i - (n - 1) / 2) * cell;
        const mark = this.bigText(x, area.y + area.h / 2, value === null ? '?' : String(value), cell * 0.5,
          value === null ? '#d9467a' : '#2d3354');
        this.popText(mark, i);
        if (value === null) this.tweens.add({ targets: mark, scale: 1.2, duration: 500, yoyo: true, repeat: -1, delay: 400 });
      });
      return;
    }

    if (show.kind === 'text') {
      // Un mot (en grand) ou une phrase à trou (sur plusieurs lignes) à lire.
      const long = show.value.length > 14;
      const cursive = show.script === 'cursive';
      const text = this.add.text(area.x + area.w / 2, area.y + area.h / 2, show.value, {
        fontFamily: cursive ? '"Playwrite FR Moderne", cursive' : 'Andika, Arial, sans-serif',
        fontSize: `${Math.round(Math.min(area.h, area.w) * (long ? 0.13 : cursive ? 0.22 : 0.26))}px`,
        color: '#2d3354', fontStyle: cursive ? 'normal' : 'bold', align: 'center',
        wordWrap: { width: area.w * 0.88 }, padding: { x: 8, y: cursive ? 24 : 6 }, lineSpacing: 6,
      }).setOrigin(0.5);
      const fit = Math.min((area.w * 0.9) / text.width, (area.h * 0.9) / text.height);
      if (fit < 1) text.setScale(fit);
      this.shown.push(text);
      this.popText(text, 0);
      return;
    }

    if (show.kind === 'sum') {
      this.drawSum(show, area, pop);
      return;
    }
    if (show.kind === 'trace' || show.kind === 'memory' || show.kind === 'code' || show.kind === 'sudoku' || show.kind === 'cake') return;

    // Objets à compter : on mélange les groupes (aux niveaux difficiles, il y a des intrus).
    const items = Phaser.Utils.Array.Shuffle(show.groups.flatMap((g, gi) =>
      Array.from({ length: g.count }, () => ({ image: g.image, counted: gi === 0 }))));
    const total = items.length;
    const cols = total <= 3 ? total : total <= 8 ? Math.ceil(total / 2) : Math.ceil(total / 3);
    const rows = Math.ceil(total / cols);
    const cell = Math.min(area.w / cols, area.h / rows) * 0.9;
    items.forEach((item, i) => {
      const r = Math.floor(i / cols);
      const inRow = Math.min(cols, total - r * cols);
      const x = area.x + area.w / 2 + ((i % cols) - (inRow - 1) / 2) * (area.w / cols);
      const y = area.y + area.h / 2 + (r - (rows - 1) / 2) * (area.h / rows);
      const img = this.add.image(x, y, item.image);
      pop(img, cell * 0.8, i);
      if (item.counted) this.counted.push(img);
    });
  }

  /** Calcul : en images (fruits, « + », fruits ; ou fruits barrés), sinon écrit en chiffres. */
  private drawSum(
    show: Extract<Show, { kind: 'sum' }>,
    area: { x: number; y: number; w: number; h: number },
    pop: (img: Phaser.GameObjects.Image, size: number, i: number) => void,
  ) {
    const cy = area.y + area.h / 2;
    if (!show.image) {
      const parts = show.total !== undefined
        ? [String(show.a), '+', '?', '=', String(show.total)]
        : [String(show.a), show.op === '+' ? '+' : '−', String(show.b), '=', '?'];
      const cell = Math.min(area.w / parts.length, area.h * 0.8);
      parts.forEach((part, i) => {
        const x = area.x + area.w / 2 + (i - (parts.length - 1) / 2) * cell;
        const color = part === '?' ? '#d9467a' : /[+−=]/.test(part) ? '#c2410c' : '#2d3354';
        const mark = this.bigText(x, cy, part, cell * (part.length > 2 ? 0.4 : 0.52), color);
        this.popText(mark, i);
        if (part === '?') this.tweens.add({ targets: mark, scale: 1.2, duration: 500, yoyo: true, repeat: -1, delay: 400 });
      });
      return;
    }
    const image = show.image;
    // Petite grille d'images (5 par ligne) centrée en (cx, cy).
    const grid = (count: number, cx: number, w: number, crossedFrom = Infinity) => {
      const perRow = Math.min(5, count);
      const rows = Math.ceil(count / 5);
      const cell = Math.min(w / perRow, (area.h * 0.9) / rows);
      for (let i = 0; i < count; i++) {
        const r = Math.floor(i / 5);
        const inRow = Math.min(5, count - r * 5);
        const x = cx + ((i % 5) - (inRow - 1) / 2) * cell;
        const y = cy + (r - (rows - 1) / 2) * cell;
        const img = this.add.image(x, y, image);
        pop(img, cell * 0.8, i);
        if (i >= crossedFrom) {
          // Fruit mangé : pâle et barré d'une croix rouge.
          img.setAlpha(0.35);
          const cross = this.add.graphics();
          cross.lineStyle(cell * 0.09, 0xe5484d, 1);
          cross.lineBetween(x - cell * 0.35, y - cell * 0.35, x + cell * 0.35, y + cell * 0.35);
          cross.lineBetween(x + cell * 0.35, y - cell * 0.35, x - cell * 0.35, y + cell * 0.35);
          cross.setAlpha(0);
          this.tweens.add({ targets: cross, alpha: 1, delay: 500 + i * 70, duration: 250 });
          this.shown.push(cross);
        }
      }
    };
    if (show.op === '-') {
      grid(show.a, area.x + area.w / 2, area.w * 0.92, show.a - show.b);
      return;
    }
    const left = area.w * (show.a / (show.a + show.b)) * 0.8;
    const right = area.w * 0.8 - left;
    grid(show.a, area.x + area.w * 0.04 + left / 2, left);
    const plus = this.bigText(area.x + area.w * 0.04 + left + area.w * 0.06, cy, '+', area.h * 0.35, '#c2410c');
    this.popText(plus, 0);
    grid(show.b, area.x + area.w * 0.96 - right / 2, right);
  }

  private bigText(x: number, y: number, text: string, size: number, color: string) {
    const mark = this.add.text(x, y, text, {
      fontFamily: "'Baloo 2', Arial Rounded MT Bold, Arial, sans-serif", fontSize: `${Math.round(size)}px`,
      color, fontStyle: 'bold',
    }).setOrigin(0.5);
    this.shown.push(mark);
    return mark;
  }

  private popText(mark: Phaser.GameObjects.Text, i: number) {
    mark.setScale(0);
    this.tweens.add({ targets: mark, scale: 1, duration: 300, delay: i * 90, ease: 'Back.easeOut' });
  }

  private makeCard(choice: Choice, x: number, y: number, size: number, index: number): Card {
    const container = this.add.container(x, y);
    const bg = this.add.graphics();
    const card: Card = { choice, container, bg, size };
    this.paintCard(card, 0xfffaf0, 0xfffaf0);
    container.add(bg);
    if (choice.image) {
      const img = this.add.image(0, 0, choice.image);
      img.setScale((size * 0.74) / Math.max(img.width, img.height));
      container.add(img);
    } else if (choice.count !== undefined) {
      container.add(this.numberFace(choice.count, size));
    } else if (choice.repeat) {
      container.add(this.pileFace(choice.repeat.image, choice.repeat.count, size));
    } else if (choice.clock) {
      container.add(this.clockFace(choice.clock.h, choice.clock.m, size));
    } else if (choice.money) {
      container.add(choice.currency ? this.currencyFace(choice.money, choice.currency, size) : this.moneyFace(choice.money, size));
    } else if (choice.shape) {
      container.add(this.shapeFace(choice.shape, size));
    } else if (choice.text) {
      container.add(this.writtenFace(choice.text.value, choice.text.script, size));
    } else if (choice.number !== undefined) {
      // Nombre écrit seul (niveau CP).
      container.add(this.add.text(0, 0, String(choice.number), {
        fontFamily: "'Baloo 2', Arial Rounded MT Bold, Arial, sans-serif",
        fontSize: `${Math.round(size * (choice.number >= 10 ? 0.42 : 0.5))}px`, color: '#2d3354', fontStyle: 'bold',
      }).setOrigin(0.5));
    }
    container.setSize(size, size);
    container.setInteractive({ useHandCursor: true });
    container.on('pointerdown', () => this.onTap(card));
    container.setScale(0);
    this.tweens.add({ targets: container, scale: 1, duration: 420, delay: index * 90, ease: 'Back.easeOut' });
    return card;
  }

  /** Carte nombre : le chiffre en grand et autant de points (on peut compter sans lire). */
  private numberFace(n: number, size: number): Phaser.GameObjects.GameObject[] {
    const digit = this.add.text(0, -size * 0.12, String(n), {
      fontFamily: "'Baloo 2', Arial Rounded MT Bold, Arial, sans-serif", fontSize: `${Math.round(size * 0.42)}px`,
      color: '#2d3354', fontStyle: 'bold',
    }).setOrigin(0.5);
    const dots = this.add.graphics();
    const perRow = 5;
    // Jusqu'à 20 points : plus petits au-delà de 10.
    const r = size * (n > 10 ? 0.025 : 0.035);
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, n - row * perRow);
      const x = ((i % perRow) - (inRow - 1) / 2) * r * 3;
      const y = size * 0.24 + row * r * 3;
      dots.fillStyle(0xe5484d, 1).fillCircle(x, y, r);
    }
    return [digit, dots];
  }

  /** Horloge à aiguilles : petite aiguille épaisse pour l'heure, grande et fine pour les minutes. */
  private clockFace(h: number, m: number, size: number): Phaser.GameObjects.GameObject[] {
    const r = size * 0.42;
    const g = this.add.graphics();
    g.fillStyle(0xfffdf5, 1).fillCircle(0, 0, r).lineStyle(size * 0.03, 0x1e88e5, 1).strokeCircle(0, 0, r);
    for (let i = 0; i < 60; i++) {
      const a = (i * Math.PI) / 30;
      const inner = i % 5 === 0 ? r * 0.86 : r * 0.92;
      g.lineStyle(i % 5 === 0 ? size * 0.012 : size * 0.005, 0x2d3354, 0.7)
        .lineBetween(Math.sin(a) * inner, -Math.cos(a) * inner, Math.sin(a) * r * 0.97, -Math.cos(a) * r * 0.97);
    }
    const numbers = Array.from({ length: 12 }, (_, i) => {
      const a = ((i + 1) * Math.PI) / 6;
      return this.add.text(Math.sin(a) * r * 0.72, -Math.cos(a) * r * 0.72, String(i + 1), {
        fontFamily: 'Andika, Arial, sans-serif', fontSize: `${Math.round(size * 0.075)}px`, color: '#2d3354', fontStyle: 'bold',
      }).setOrigin(0.5);
    });
    const hands = this.add.graphics();
    const hourAngle = (((h % 12) + m / 60) * Math.PI) / 6;
    const minuteAngle = (m * Math.PI) / 30;
    hands.lineStyle(size * 0.04, 0x2d3354, 1)
      .lineBetween(0, 0, Math.sin(hourAngle) * r * 0.48, -Math.cos(hourAngle) * r * 0.48);
    hands.lineStyle(size * 0.022, 0xe5484d, 1)
      .lineBetween(0, 0, Math.sin(minuteAngle) * r * 0.78, -Math.cos(minuteAngle) * r * 0.78);
    hands.fillStyle(0x2d3354, 1).fillCircle(0, 0, size * 0.03);
    return [g, ...numbers, hands];
  }

  /**
   * Pièces et billets en euros, dessinés : billets en haut (deux par ligne),
   * pièces en dessous ; tout rétrécit s'il y en a beaucoup.
   */
  private moneyFace(items: number[], size: number): Phaser.GameObjects.GameObject[] {
    const objects: Phaser.GameObjects.GameObject[] = [];
    const g = this.add.graphics();
    objects.push(g);
    const label = (x: number, y: number, text: string, px: number) => {
      objects.push(this.add.text(x, y, text, {
        fontFamily: 'Andika, Arial, sans-serif', fontSize: `${Math.round(px)}px`, color: '#2d3354', fontStyle: 'bold',
      }).setOrigin(0.5));
    };
    const bills = items.filter((c) => c >= 500);
    const coins = items.filter((c) => c < 500);
    const coinsPerRow = coins.length <= 4 ? coins.length : 3;
    const billRows = Math.ceil(bills.length / 2);
    const coinRows = coinsPerRow ? Math.ceil(coins.length / coinsPerRow) : 0;
    const billRow = 0.25;
    const coinRow = 0.23;
    const height = billRows * billRow + coinRows * coinRow;
    // Échelle : tout tient dans 90 % de la carte.
    const k = size * Math.min(1, 0.9 / height);
    let y = (-height / 2) * k;

    const billColors: Record<number, number> = { 500: 0x9aa9a3, 1000: 0xe2867a, 2000: 0x6f9fdc };
    const bw = 0.4 * k;
    const bh = 0.21 * k;
    for (let row = 0; row < billRows; row++) {
      const inRow = bills.slice(row * 2, row * 2 + 2);
      const cy = y + (billRow * k) / 2;
      inRow.forEach((c, i) => {
        const x = (i - (inRow.length - 1) / 2) * bw * 1.1;
        g.fillStyle(billColors[c], 1).fillRoundedRect(x - bw / 2, cy - bh / 2, bw, bh, 0.02 * k)
          .lineStyle(0.008 * k, 0x2d3354, 0.8).strokeRoundedRect(x - bw / 2, cy - bh / 2, bw, bh, 0.02 * k);
        label(x, cy, `${c / 100} €`, 0.08 * k);
      });
      y += billRow * k;
    }

    // Les vraies pièces n'ont pas toutes la même taille : 2 € la plus grande, 1 centime la plus petite.
    const radius: Record<number, number> = { 1: 0.072, 2: 0.08, 5: 0.088, 10: 0.083, 20: 0.09, 50: 0.098, 100: 0.095, 200: 0.104 };
    coins.forEach((c, i) => {
      const row = Math.floor(i / coinsPerRow);
      const inRow = Math.min(coinsPerRow, coins.length - row * coinsPerRow);
      const x = ((i % coinsPerRow) - (inRow - 1) / 2) * coinRow * k;
      const cy = y + (row + 0.5) * coinRow * k;
      const r = (radius[c] ?? 0.085) * k;
      const copper = 0xc8794a;
      const gold = 0xe2b33c;
      const silver = 0xc9ccd3;
      const [outer, inner] = c === 100 ? [gold, silver] : c === 200 ? [silver, gold] : c >= 10 ? [gold, gold] : [copper, copper];
      g.fillStyle(outer, 1).fillCircle(x, cy, r).lineStyle(0.007 * k, 0x2d3354, 0.8).strokeCircle(x, cy, r);
      if (inner !== outer) g.fillStyle(inner, 1).fillCircle(x, cy, r * 0.68);
      label(x, cy, c >= 100 ? `${c / 100}€` : `${c}c`, r * 0.85);
    });
    return objects;
  }

  /**
   * Pièces et billets d'une autre monnaie (montants entiers) : billets colorés en haut,
   * pièces dorées ou argentées en dessous, avec le symbole de la monnaie.
   */
  private currencyFace(items: number[], code: string, size: number): Phaser.GameObjects.GameObject[] {
    const cur = CURRENCIES[code];
    const locale = langInfo(lang()).locale;
    const objects: Phaser.GameObjects.GameObject[] = [];
    const g = this.add.graphics();
    objects.push(g);
    const label = (x: number, y: number, value: number, room: number) => {
      const text = moneyLabel(code, value, locale);
      // Le texte rétrécit s'il est long (« 10 000 Rp »).
      const px = Math.min(room * 0.42, (room * 1.7) / Math.max(3, text.length));
      objects.push(this.add.text(x, y, text, {
        fontFamily: 'Andika, Arial, sans-serif', fontSize: `${Math.round(px)}px`, color: '#2d3354', fontStyle: 'bold',
      }).setOrigin(0.5));
    };
    const bills = items.filter((v) => isNote(cur, v));
    const coins = items.filter((v) => !isNote(cur, v));
    const coinsPerRow = coins.length <= 4 ? coins.length : 3;
    const billRows = Math.ceil(bills.length / 2);
    const coinRows = coinsPerRow ? Math.ceil(coins.length / coinsPerRow) : 0;
    const billRow = 0.25;
    const coinRow = 0.23;
    const height = billRows * billRow + coinRows * coinRow;
    const k = size * Math.min(1, 0.9 / height);
    let y = (-height / 2) * k;
    const bw = 0.4 * k;
    const bh = 0.21 * k;
    for (let row = 0; row < billRows; row++) {
      const inRow = bills.slice(row * 2, row * 2 + 2);
      const cy = y + (billRow * k) / 2;
      inRow.forEach((v, i) => {
        const x = (i - (inRow.length - 1) / 2) * bw * 1.1;
        g.fillStyle(cur.notes[v], 1).fillRoundedRect(x - bw / 2, cy - bh / 2, bw, bh, 0.02 * k)
          .lineStyle(0.008 * k, 0x2d3354, 0.8).strokeRoundedRect(x - bw / 2, cy - bh / 2, bw, bh, 0.02 * k);
        // Un médaillon clair pour que la valeur se lise sur toutes les couleurs.
        g.fillStyle(0xffffff, 0.55).fillEllipse(x, cy, bw * 0.7, bh * 0.62);
        label(x, cy, v, bh);
      });
      y += billRow * k;
    }
    const metals: Record<string, [number, number]> = {
      gold: [0xe2b33c, 0xe2b33c], silver: [0xc9ccd3, 0xc9ccd3], copper: [0xc8794a, 0xc8794a],
      'gold-silver': [0xe2b33c, 0xc9ccd3], 'silver-gold': [0xc9ccd3, 0xe2b33c],
    };
    const values = Object.keys(cur.coins).map(Number).sort((a, b) => a - b);
    coins.forEach((v, i) => {
      const row = Math.floor(i / coinsPerRow);
      const inRow = Math.min(coinsPerRow, coins.length - row * coinsPerRow);
      const x = ((i % coinsPerRow) - (inRow - 1) / 2) * coinRow * k;
      const cy = y + (row + 0.5) * coinRow * k;
      // Les grosses pièces sont un peu plus grandes.
      const r = (0.08 + (0.024 * values.indexOf(v)) / Math.max(1, values.length - 1)) * k;
      const [outer, inner] = metals[cur.coins[v]];
      g.fillStyle(outer, 1).fillCircle(x, cy, r).lineStyle(0.007 * k, 0x2d3354, 0.8).strokeCircle(x, cy, r);
      if (inner !== outer) g.fillStyle(inner, 1).fillCircle(x, cy, r * 0.68);
      label(x, cy, v, r * 1.6);
    });
    return objects;
  }

  /** Forme colorée, grande ou petite. */
  private shapeFace(card: ShapeCard, size: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    const r = size * (card.small ? 0.2 : 0.34);
    g.fillStyle(card.color, 1).lineStyle(size * 0.02, 0x2d3354, 0.9);
    const poly = (points: [number, number][]) => {
      const pts = points.map(([x, y]) => new Phaser.Geom.Point(x * r, y * r));
      g.fillPoints(pts, true).strokePoints(pts, true);
    };
    switch (card.shape) {
      case 'circle': g.fillCircle(0, 0, r).strokeCircle(0, 0, r); break;
      case 'square': g.fillRect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7).strokeRect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7); break;
      case 'rectangle': g.fillRect(-r, -r * 0.55, r * 2, r * 1.1).strokeRect(-r, -r * 0.55, r * 2, r * 1.1); break;
      case 'oval': g.fillEllipse(0, 0, r * 2, r * 1.3).strokeEllipse(0, 0, r * 2, r * 1.3); break;
      case 'triangle': poly([[0, -1], [1, 0.8], [-1, 0.8]]); break;
      case 'diamond': poly([[0, -1], [0.7, 0], [0, 1], [-0.7, 0]]); break;
      case 'hexagon': poly(Array.from({ length: 6 }, (_, i): [number, number] =>
        [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)])); break;
      case 'cross': poly([[-0.3, -1], [0.3, -1], [0.3, -0.3], [1, -0.3], [1, 0.3], [0.3, 0.3], [0.3, 1], [-0.3, 1],
        [-0.3, 0.3], [-1, 0.3], [-1, -0.3], [-0.3, -0.3]]); break;
      case 'star': poly(Array.from({ length: 10 }, (_, i): [number, number] => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const k = i % 2 === 0 ? 1 : 0.45;
        return [Math.cos(a) * k, Math.sin(a) * k + 0.08];
      })); break;
      case 'heart': poly(Array.from({ length: 40 }, (_, i): [number, number] => {
        const t = (i / 40) * Math.PI * 2;
        return [(16 * Math.sin(t) ** 3) / 17, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17];
      })); break;
    }
    return g;
  }

  /** Carte écrite : CAPITALES et minuscules en police de lecture (Andika), attaché en cursive scolaire. */
  private writtenFace(value: string, script: Script, size: number): Phaser.GameObjects.Text {
    const cursive = script === 'cursive';
    const text = this.add.text(0, cursive ? -size * 0.04 : 0, value, {
      fontFamily: cursive ? '"Playwrite FR Moderne", cursive' : 'Andika, Arial, sans-serif',
      fontSize: `${Math.round(size * (value.length <= 2 ? 0.42 : cursive ? 0.2 : 0.24))}px`,
      color: '#2d3354',
      fontStyle: cursive ? 'normal' : 'bold',
      padding: { x: 8, y: cursive ? 24 : 6 },
    }).setOrigin(0.5);
    // Les mots longs rétrécissent pour tenir dans la carte.
    const fit = (size * 0.86) / text.width;
    if (fit < 1) text.setScale(fit);
    return text;
  }

  /** Carte « tas » : la même image répétée `count` fois, en petit. */
  private pileFace(image: string, count: number, size: number): Phaser.GameObjects.GameObject[] {
    const cols = count <= 4 ? 2 : count <= 9 ? 3 : 4;
    const rows = Math.ceil(count / cols);
    const cell = (size * 0.8) / Math.max(cols, rows);
    return Array.from({ length: count }, (_, i) => {
      const r = Math.floor(i / cols);
      const inRow = Math.min(cols, count - r * cols);
      const img = this.add.image(((i % cols) - (inRow - 1) / 2) * cell, (r - (rows - 1) / 2) * cell, image);
      return img.setScale((cell * 0.85) / Math.max(img.width, img.height));
    });
  }

  /** Carte crème « bonbon » : ombre douce, tranche dorée en dessous, reflet en haut, liseré de couleur. */
  private paintCard(card: Card, fill: number, border: number, borderWidth = card.size * 0.035) {
    const s = card.size;
    const r = s * 0.16;
    const rim = fill === 0xfffaf0 ? 0xead2a6 : Phaser.Display.Color.ValueToColor(fill).darken(18).color;
    card.bg.clear();
    card.bg.fillStyle(0x1e2846, 0.16).fillRoundedRect(-s / 2 + s * 0.01, -s / 2 + s * 0.06, s, s, r);
    card.bg.fillStyle(rim, 1).fillRoundedRect(-s / 2, -s / 2, s, s, r);
    card.bg.fillStyle(fill, 1).fillRoundedRect(-s / 2, -s / 2, s, s * 0.95, r);
    card.bg.fillStyle(0xffffff, 0.7).fillRoundedRect(-s * 0.4, -s * 0.46, s * 0.8, s * 0.12, s * 0.06);
    if (border !== fill) card.bg.lineStyle(borderWidth, border, 1).strokeRoundedRect(-s / 2, -s / 2, s, s, r);
  }

  private celebrateCard(card: Card) {
    this.paintCard(card, 0xf2ffe8, 0x43b649, card.size * 0.07);
    this.tweens.add({ targets: card.container, scale: 1.12, duration: 180, yoyo: true, ease: 'Quad.easeOut' });
    this.cards.filter((c) => c !== card).forEach((c) => c.container.setAlpha(0.45));
    const p = this.add.particles(card.container.x, card.container.y, 'ui-star', {
      speed: { min: 180, max: 420 }, scale: { start: 0.18, end: 0 }, lifespan: 700, emitting: false,
    });
    p.explode(14);
    this.time.delayedCall(900, () => p.destroy());
  }

  private dimCard(card: Card) {
    this.paintCard(card, 0xdddddd, 0xbbbbbb);
    this.tweens.add({
      targets: card.container, x: card.container.x + 12, duration: 50, yoyo: true, repeat: 3,
      onComplete: () => this.tweens.add({ targets: card.container, scale: 0.85, alpha: 0.35, duration: 200 }),
    });
  }

  private glowCard(card: Card) {
    this.paintCard(card, 0xfff6d5, 0xffb020, card.size * 0.07);
    this.tweens.add({ targets: card.container, scale: 1.07, duration: 400, yoyo: true, repeat: -1 });
  }
}

/** Images à charger pour ce qui est montré au-dessus des réponses. */
function showImages(show?: Show): (string | undefined)[] {
  if (!show) return [];
  if (show.kind === 'count') return show.groups.map((g) => g.image);
  if (show.kind === 'silhouette' || show.kind === 'image') return [show.image];
  if (show.kind === 'sum') return [show.image];
  if (show.kind === 'text' || show.kind === 'trace') return [];
  if (show.kind === 'memory') return show.images;
  if (show.kind === 'sequence') return show.images.map((i) => i ?? undefined);
  return [];
}
