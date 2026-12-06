import Phaser from 'phaser';
import { app, planetSeries } from '../core/app';
import { handOver, shouldHandOver } from '../ui/handover';
import { chooseEnvelope } from '../ui/envelopes';
import { Leftover } from '../core/progress';
import { SeriesResult } from '../core/series';
import { vibrate } from '../core/haptics';
import { Sfx } from '../core/sfx';
import { feed, growthProgress } from '../domain/progression';
import { foodXp } from '../domain/rewards';
import { Dino, DinoReaction } from '../dino/Dino';
import { Basket3D, BASKET_WIDTH } from '../dino3d/basket';
import { Prop3D } from '../dino3d/prop';
import { arrowTexture, candyButton, card, INK, label, ribbonBanner, setHighlight, starTexture } from '../ui/kit';
import { Guide } from '../ui/Guide';
import { goTo, exitButton, unit } from '../ui/scenery';
import { drawBackdrop } from '../ui/backdrop';
import { BaseScene } from './BaseScene';
import { t } from '../i18n';

const MAX_SHOWN = 10;

/** Le dino réclame à manger, chaque fois d'une autre façon. */
const HUNGER: { reaction: DinoReaction; line: string; look?: boolean }[] = [
  { reaction: 'growl', line: 'hunger.growl' },
  { reaction: 'lookAround', line: 'hunger.look', look: true },
  { reaction: 'beg', line: 'hunger.beg' },
  { reaction: 'gape', line: 'hunger.gape' },
  { reaction: 'oops', line: 'hunger.sad' },
];

export interface EndData {
  result: SeriesResult;
  /** Partie lancée par la planète : « rejouer » relance une série de la planète. */
  mixed?: boolean;
}

/**
 * Fin de série : étoiles, puis les fruits gagnés tombent dans un panier en 3D
 * (un modèle par fruit). L'enfant donne tout le panier au dino d'un seul geste
 * (toucher ou glisser) ; le dino avale les fruits à la file, d'une seule
 * mastication, et sa jauge de croissance se remplit.
 */
export class EndScene extends BaseScene {
  private dino!: Dino;
  private guide!: Guide;
  /** L'image du panier 3D ; son point d'attache est le dessous du panier. */
  private basket?: Prop3D;
  private basket3d?: Basket3D;
  private basketHome = new Phaser.Math.Vector2();
  /** Taille du panier à l'écran. */
  private basketSize = 0;
  private fruits: { leftover: Leftover; slot: number }[] = [];
  private again!: Phaser.GameObjects.Container;
  private feeding = false;
  private eatenCount = 0;

  constructor() {
    super('End');
  }

  create(data: EndData) {
    this.initBase();
    // Le soir, cette série était la dernière.
    app.progress.markNightSeries();
    drawBackdrop(this, 'stars');
    const r = data.result;
    const { width: W, height: H } = this.scale;
    const u = unit(this);
    this.fruits = [];
    this.basket = undefined;
    this.feeding = false;
    this.eatenCount = 0;

    exitButton(this);
    // Le dino à gauche ; à droite, la carte « Bravo ! » avec les étoiles de la série.
    this.dino = new Dino(this, W * 0.25, H * 0.95, u * 0.56);
    this.dino.setBellyFill(growthProgress(app.progress.dino));
    this.guide = new Guide(this, u * 0.16);

    const cx = W * 0.64, cy = H * 0.4;
    const panel = card(this, cx, cy, Math.min(W * 0.5, u * 0.95), u * 0.42);
    const title = r.stars >= 3 ? t('ui.end.3', {}, 'Bravo !') : r.stars === 2 ? t('ui.end.2', {}, 'Super !') : r.stars === 1 ? t('ui.end.1', {}, 'Bien joué !') : t('ui.end.0', {}, 'On continue !');
    const banner = ribbonBanner(this, cx, cy - u * 0.24, title, u * 0.075, 'orange');
    const text = label(this, cx, cy - u * 0.075, t('ui.end.done', {}, 'Tu as terminé la série !'), { size: u * 0.05, color: INK, weight: '800' });
    [panel, banner, text].forEach((o, i) => {
      o.setScale(0);
      this.tweens.add({ targets: o, scale: 1, duration: 380, delay: 80 * i, ease: 'Back.easeOut' });
    });
    this.again = candyButton(this, cx, H * 0.86, u * 0.4, u * 0.13, 'green', t('ui.end.again', {}, 'Rejouer'), () => {
      // Temps de jeu du jour atteint : retour à l'accueil, où le dino va se coucher.
      if (app.progress.timeIsUp()) goTo(this, 'Home');
      else goTo(this, 'Game', data.mixed ? planetSeries() : { gameId: r.gameId });
    }, arrowTexture(this, 'play'), true);
    this.again.setVisible(false);

    const stars = [0, 1, 2].map((i) => {
      const star = this.add.image(cx + (i - 1) * u * 0.15, cy + u * 0.07 - (i === 1 ? u * 0.02 : 0), starTexture(this, true));
      star.setScale((u * (i === 1 ? 0.15 : 0.13)) / star.width);
      return star;
    });

    // Les fruits gagnés, plus ceux gardés d'une partie précédente (ventre plein).
    const earned: Leftover[] = r.earned.map((food) => ({ food, xp: foodXp(food, r.level) }));
    const all = [...earned, ...app.progress.leftovers];
    app.progress.leftovers = all;
    const shown = all.slice(0, MAX_SHOWN);

    this.run(async () => {
      for (let i = 0; i < r.stars; i++) {
        await this.wait(380);
        Sfx.play('star');
        stars[i].setTexture(starTexture(this));
        this.tweens.add({ targets: stars[i], scale: { from: stars[i].scale * 1.6, to: stars[i].scale }, duration: 400, ease: 'Back.easeOut' });
      }
      const group = r.stars === 3 ? (r.firstTrySuccesses === r.total ? 'series_perfect' : 'series_great')
        : r.stars === 2 ? 'series_good' : r.stars === 1 ? 'series_ok' : 'series_encourage';
      this.dino.react(r.stars >= 3 ? 'celebrate' : r.stars === 2 ? 'cheer' : r.stars === 1 ? 'fistPump' : 'think');
      await this.say(group);
      if (shown.length === 0) {
        await this.say('end.nothing');
        await this.showAgain();
        return;
      }
      this.makeBasket(shown, W * 0.44, H * 0.85);
      await this.wait(500 + shown.length * 120);
      this.showBasketHint();
      await this.say('end.feed');
      this.armFeedReminder();
    });
  }

  /** Le panier, rempli des fruits qui y tombent un par un. Toucher ou glisser = tout donner. */
  private makeBasket(foods: Leftover[], x: number, y: number) {
    const u = unit(this);
    const size = this.basketSize = u * 0.3;
    // La vue est large : les fruits y tombent de haut, puis sautent jusqu'à la bouche du dino.
    const prop = new Prop3D(this, x, y + size * 0.3, { unitPx: size / BASKET_WIDTH, width: 4.4, height: 3.4, below: 0.3 });
    prop.image.setDepth(10);
    const basket = new Basket3D(prop.stage.scene);
    basket.appear();
    prop.onUpdate = (dt) => basket.update(dt);
    foods.forEach((leftover, i) => {
      basket.drop(leftover.food, i, 0.3 + i * 0.12);
      this.fruits.push({ leftover, slot: i });
    });
    const img = prop.image;
    img.setInteractive({ hitArea: prop.hitBox(BASKET_WIDTH * 1.1, 1.3), hitAreaCallback: Phaser.Geom.Rectangle.Contains, draggable: true, useHandCursor: true });
    this.basket = prop;
    this.basket3d = basket;
    this.basketHome.set(img.x, img.y);
    img.on('dragstart', () => { this.guide.hide(); this.clearIdle(); });
    img.on('drag', (_p: Phaser.Input.Pointer, dx: number, dy: number) => img.setPosition(dx, dy));
    img.on('dragend', () => this.giveBasket(false));
    img.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (p.getDistance() < 12) this.giveBasket(true);
    });
  }

  /** Le milieu du panier à l'écran. */
  private basketPoint() {
    const img = this.basket!.image;
    return { x: img.x, y: img.y - this.basketSize * 0.3 };
  }

  private showBasketHint() {
    if (this.basket && !this.feeding) this.guide.tap(this.basketPoint());
  }

  /**
   * Le panier n'arrive pas : le dino réclame, chaque fois autrement (ventre qui
   * gargouille, il regarde les fruits, il supplie, il ouvre grand la bouche…).
   */
  private armFeedReminder(step = 0) {
    this.armIdle([[step === 0 ? 6000 : 7000, () => this.run(async () => {
      if (this.feeding || !this.basket) return;
      const ask = HUNGER[step % HUNGER.length];
      this.dino.react(ask.reaction);
      if (ask.reaction === 'growl') {
        Sfx.play('rumble');
        vibrate(400);
      }
      if (ask.look) this.dino.pointAt(this.basketPoint().x, this.basketPoint().y);
      this.showBasketHint();
      await this.say(ask.line);
      this.armFeedReminder(step + 1);
    })]]);
  }

  /**
   * Après un bon repas, une fois sur deux : le ventre du dino gargouille (le téléphone vibre
   * doucement), et il dit que son ventre est content.
   */
  private async afterMeal() {
    if (Math.random() < 0.5) return;
    await this.wait(400);
    Sfx.play('rumble');
    vibrate([120, 80, 160]);
    this.dino.react('happy');
    await this.wait(900);
    await this.say('tummy');
  }

  /** Le panier vient près de la bouche du dino, qui avale les fruits à la file. */
  private giveBasket(tapped: boolean) {
    const basket = this.basket?.image;
    if (!basket || this.feeding) return;
    const mouth = this.dino.mouthWorldPoint();
    const at = this.basketPoint();
    const near = Phaser.Math.Distance.Between(at.x, at.y, mouth.x, mouth.y) < unit(this) * 0.35;
    if (!near && !tapped) {
      this.tweens.add({ targets: basket, x: this.basketHome.x, y: this.basketHome.y, duration: 300, ease: 'Back.easeOut' });
      return;
    }
    this.feeding = true;
    this.clearIdle();
    this.guide.hide();
    basket.disableInteractive();
    this.tweens.add({
      targets: basket, x: mouth.x + unit(this) * 0.2, y: mouth.y + unit(this) * 0.16 + this.basketSize * 0.3, duration: 400, ease: 'Sine.easeOut',
      onComplete: () => this.run(() => this.eatAll()),
    });
  }

  private async eatAll() {
    const prop = this.basket!;
    const mouth = this.dino.mouthWorldPoint();
    // La bouche du dino, vue depuis le monde 3D du panier (un peu en avant : les fruits passent devant l'anse).
    const target = prop.pointAt(mouth.x, mouth.y, 0.3);
    let leveledUp = false;
    let full = false;
    const meal = [...this.fruits];
    // Un repas vif mais doux : une seule mastication et un seul bruit pour tout le panier,
    // les fruits sautent dans la bouche l'un derrière l'autre (au plus deux secondes en tout).
    const pace = Phaser.Math.Clamp(1700 / meal.length, 170, 320);
    for (const [i, fruit] of meal.entries()) {
      const result = feed(app.progress.dino, fruit.leftover.xp, app.progress.xpEatenToday());
      if (result.outcome === 'full' || result.outcome === 'maxLevel') {
        full = true;
        break;
      }
      if (i === 0) {
        Sfx.play('chomp');
        this.dino.react('eat');
      }
      this.basket3d!.take(fruit.slot, target, 0.26);
      this.fruits = this.fruits.filter((f) => f !== fruit);
      app.progress.leftovers = app.progress.leftovers.filter((l) => l !== fruit.leftover);
      app.progress.saveFeeding(result.dino, result.xpEatenToday);
      this.eatenCount++;
      // La jauge du ventre monte quand le fruit arrive dans la bouche.
      this.time.delayedCall(240, () => this.dino.setBellyFill(growthProgress(result.dino)));
      leveledUp ||= result.outcome === 'levelUp';
      await this.wait(pace);
    }
    await this.wait(300);
    // Le panier vide s'en va (il reste là, avec ses fruits, si le ventre est plein).
    if (!full) {
      this.tweens.add({ targets: prop.image, alpha: 0, duration: 300, onComplete: () => prop.destroy() });
      this.basket = undefined;
    }
    const eaten = Math.min(this.eatenCount, MAX_SHOWN);
    if (full) {
      this.dino.react('think');
      await this.say('full');
    } else {
      await this.say('eating');
    }
    // Il a bien mangé (ou il a le ventre plein) : ça fait des bruits rigolos !
    if (full || eaten >= 3) await this.afterMeal();
    if (leveledUp) {
      Sfx.play('levelUp');
      this.dino.react('levelUp');
      await this.say('level_up');
    }
    // Chaque niveau gagné : un objet à choisir, au vestiaire (l'enfant y habille son dino).
    if (app.progress.collection.pending > 0) {
      this.again.setVisible(false);
      this.dino.react('cheer');
      await this.say('gift.go');
      // Au vestiaire, une fois le cadeau mis, retour à l'accueil (et au tour de l'enfant suivant si on alterne).
      goTo(this, 'Wardrobe', { afterSeries: true });
      return;
    }
    await this.showAgain();
  }

  /** Le dino montre le bouton vert pour rejouer (le soir : il dit bonne nuit et va se coucher). */
  private async showAgain() {
    this.clearIdle();
    // Sans limite de temps ni heure du coucher : l'enveloppe du jour arrive après quelques séries.
    // (Quand le temps est fini ou le soir, elle attend l'enfant à l'accueil, avant le dodo.)
    if (app.progress.envelopeDue() && !app.progress.timeIsUp() && !app.progress.isSleeping()) {
      this.again.setVisible(false);
      await chooseEnvelope(this, this.dino);
      if (!this.alive) return;
    }
    if (app.progress.isSleeping()) {
      this.dino.react('yawn');
      await this.say('night.goodnight');
      goTo(this, 'Home');
      return;
    }
    // Plusieurs enfants qui alternent : c'est au tour du suivant.
    if (shouldHandOver()) {
      this.dino.react('wave');
      await handOver();
      if (!this.alive) return;
      goTo(this, 'Home', { switched: true });
      return;
    }
    this.again.setVisible(true).setScale(0);
    this.tweens.add({ targets: this.again, scale: 1, duration: 350, ease: 'Back.easeOut',
      onComplete: () => setHighlight(this.again, true) });
    this.dino.pointAt(this.again.x, this.again.y);
    this.guide.tap(this.again);
    await this.say('end.again');
  }
}
