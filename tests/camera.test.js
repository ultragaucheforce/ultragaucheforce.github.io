// La caméra verticale : posée pendant un saut, qui regarde en bas en chute, et le héros toujours loin des bords.
// Un `Renderer` sans canevas : seules `snap`, `target`, `follow` et `absorb` servent, comme dans la boucle de main.js.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadContent } from '../tools/content.mjs';
import { Game } from '../src/sim/game.js';
import { FEEL } from '../src/sim/hero.js';
import { TILE } from '../src/sim/world.js';
import { botActions } from '../src/sim/bot.js';
import { Renderer } from '../src/client/render.js';

const { bundle } = loadContent();

// Les vues réelles, en pixels du jeu : 844 × 390 au pouce (dpr 3), et un ordinateur 1440 × 900 (dpr 2) au clavier.
// `ratio` : pixels CSS par pixel du jeu ; le HUD garde le haut de l'image jusqu'à `ceiling()` (60 px du jeu au pouce).
const PHONE = { viewW: 507, viewH: 234, anchor: 0.58, ratio: 5 / 3 };
const DESK = { viewW: 360, viewH: 225, anchor: 0.62, ratio: 4 };

function camera(view) {
  const r = Object.create(Renderer.prototype);
  return Object.assign(r, { ...view, hudBottom: 0, cam: { x: 0, y: 0 } });
}

/** Le rebord de `ledge.mjs` : un plateau de 20 tuiles, et 30 tuiles plus bas le sol. */
function ledge() {
  const rows = Array.from({ length: 80 }, (_, y) => Array.from({ length: 80 }, (_, x) => (y >= 60 || (x < 20 && y >= 30) ? 'T' : '.')));
  rows[29][14] = 'D';
  return { titre: 'rebord', manchette: [], panneaux: {}, legende: {}, boss: '', cortege: false, fond: 'ville', carte: rows.map((r) => r.join('')) };
}

/** Une carte de `height` rangées, de la terre à partir de la rangée `floor`, le héros à la rangée `spawn`. */
function level(width, height, floor, spawn = floor - 1) {
  const rows = Array.from({ length: height }, (_, y) => (y >= floor ? 'T' : '.').repeat(width).split(''));
  rows[spawn][2] = 'D';
  return { titre: 'caméra', manchette: [], panneaux: {}, legende: {}, boss: '', cortege: false, fond: 'ville', carte: rows.map((r) => r.join('')) };
}

test('un saut sur place : la vue bouge de moins de 6 px (elle en bougeait 50)', () => {
  for (const view of [PHONE, DESK]) {
    const game = new Game(bundle, 'saut', { level: level(80, 60, 30) /* du ciel et de la terre : la caméra loin des bords de la carte */, hero: 'aubry', invincible: true });
    for (let i = 0; i < 40; i++) game.step({});
    assert.ok(game.hero.onGround, 'posé avant de sauter');
    const r = camera(view);
    r.snap(game);
    const y0 = r.cam.y;
    let moved = 0;
    let rose = 0;
    const feet = game.hero.y;
    for (let i = 0; i < 90; i++) {
      game.step({ jump: i < 30 });
      r.follow(game);
      moved = Math.max(moved, Math.abs(r.cam.y - y0));
      rose = Math.max(rose, feet - game.hero.y);
    }
    assert.ok(rose > 40, `il a sauté (${rose.toFixed(0)} px)`);
    assert.ok(game.hero.onGround, 'retombé');
    assert.ok(moved < 6, `vue ${view.viewH} px : elle a bougé de ${moved.toFixed(1)} px`);
  }
});

test('en pleine chute, au téléphone, au moins 80 px visibles sous les pieds (il y en avait 32)', () => {
  const height = 160; // un puits assez profond pour une chute établie loin du bas de la carte
  const game = new Game(bundle, 'puits', { level: level(40, height, height - 1, 4), hero: 'aubry', invincible: true });
  const r = camera(PHONE);
  r.snap(game);
  const bottom = height * TILE - PHONE.viewH; // la caméra posée au bas de la carte ne dit rien de la chute
  let full = 0;
  let least = Infinity;
  for (let i = 0; i < 600 && !game.hero.onGround; i++) {
    game.step({});
    r.follow(game);
    const { hero } = game;
    full = hero.vy >= FEEL.maxFall ? full + 1 : 0;
    if (full < 60 || r.target(game).y >= bottom) continue; // une seconde à pleine vitesse, la cible loin du bas de la carte
    least = Math.min(least, Math.round(r.cam.y) + PHONE.viewH - (hero.y + hero.h));
  }
  assert.ok(Number.isFinite(least), 'une chute établie a été mesurée');
  assert.ok(least >= 80, `${least} px sous les pieds`);
});

test('quitter un rebord et atterrir 30 tuiles plus bas : la vitesse de la vue change de 2 px par pas au plus', () => {
  for (const jump of [true, false]) {
    const game = new Game(bundle, 'rebord', { level: ledge(), hero: 'aubry', invincible: true });
    for (let i = 0; i < 40; i++) game.step({});
    const r = camera(PHONE);
    r.snap(game);
    let y = r.cam.y;
    let speed = 0;
    let jolt = 0;
    let fastest = 0;
    let landed = false;
    for (let i = 0; i < 200; i++) {
      const { hero } = game;
      game.step({ right: true, jump: jump && hero.x > 19 * TILE - 30 && hero.x < 20 * TILE });
      fastest = Math.max(fastest, game.hero.vy);
      landed ||= game.hero.onGround && game.hero.y > 50 * TILE;
      r.follow(game);
      const v = r.cam.y - y;
      jolt = Math.max(jolt, Math.abs(v - speed));
      speed = v;
      y = r.cam.y;
    }
    assert.ok(fastest >= FEEL.maxFall && landed, `${jump ? 'saute du rebord' : 'marche hors du rebord'} : chute à pleine vitesse, puis au sol`);
    assert.ok(jolt <= 2, `${jump ? 'saute du rebord' : 'marche hors du rebord'} : ${jolt.toFixed(1)} px/pas²`);
  }
});

test('la cible : le dernier appui dans la bande, le haut de la bande au-delà, plus bas en chute', () => {
  const world = { w: 400, h: 400 };
  const r = camera(PHONE);
  const at = (rest, vy = 0, from = 600) => {
    const hero = { x: 3000, y: from - 14, w: 12, h: 14, vy, facing: 1, aim: 0, onGround: false, onWall: 0 };
    Object.assign(r, { rest, shift: 0 });
    for (let i = 0; i < 60; i++) r.settle(hero); // le décalage arrivé
    return from - r.target({ hero, world }).y; // où sont les pieds dans la vue
  };
  const posed = Math.round(PHONE.viewH * PHONE.anchor); // pieds au sol : 136 px du haut
  assert.equal(at(650), posed - 50, 'à 50 px au-dessus du dernier appui, la cible le garde : les pieds montent dans la vue');
  assert.equal(at(900), posed - Math.round(PHONE.viewH * 0.35), 'au-delà de la bande (0,35 × la vue), la cible suit depuis son haut');
  assert.equal(at(500, FEEL.maxFall), posed - Math.round(PHONE.viewH * 0.25), 'en chute à pleine vitesse, la vue descend de 0,25 × sa hauteur : les pieds montent d’autant');
  assert.equal(at(500, 150), posed, 'en chute lente, rien de plus');
});

test('après une mort, le dernier appui d’avant ne vaut plus : la cible part des pieds reposés', () => {
  const game = new Game(bundle, 'rebord', { level: ledge(), hero: 'aubry', invincible: true });
  const r = camera(PHONE);
  r.snap(game);
  for (let i = 0; i < 300 && !(game.hero.onGround && game.hero.y > 50 * TILE); i++) {
    game.step({ right: true });
    r.follow(game);
  }
  assert.ok(game.hero.y > 50 * TILE, 'descendu au pied du rebord');
  for (let i = 0; i < 60; i++) { game.step({}); r.follow(game); }
  game.respawn(); // reposé au point de départ, sur le rebord, 30 tuiles plus haut, et en l'air
  game.step({});
  r.follow(game); // main.js : la caméra suit, puis les événements arrivent
  r.absorb(game.events.splice(0).filter((e) => e.type === 'respawn'));
  assert.equal(r.rest, null, 'oublié à la reprise');
  r.settle(game.hero);
  assert.equal(r.rest, game.hero.y + game.hero.h, 'le nouveau dernier appui : les pieds reposés');
  for (let i = 0; i < 30; i++) { game.step({}); r.follow(game); }
  assert.equal(r.shift, 0, 'au sol sur le rebord, aucun décalage');
});

for (const id of ['chaine-info', 'bismillah']) {
  test(`une partie entière du robot dans « ${id} » : le héros jamais sous le HUD, ni à moins de 24 px du bas`, () => {
    for (const view of [PHONE, DESK]) {
      const game = new Game(bundle, id, { seed: 7, invincible: true });
      const r = camera(view);
      r.snap(game);
      const memo = {};
      let top = Infinity;
      let low = Infinity;
      let steps = 0;
      for (; steps < 60 * 420 && game.status === 'playing'; steps++) {
        game.step(botActions(game, memo));
        r.follow(game);
        // Comme main.js : le carton d'un camarade libéré se ferme sur la caméra arrivée ; une reprise passe par `absorb`.
        if (game.events.some((e) => e.type === 'heroCard')) Object.assign(r.cam, r.target(game));
        r.absorb(game.events.splice(0).filter((e) => e.type === 'respawn'));
        const { hero } = game;
        if (hero.dead) continue;
        const cy = Math.round(r.cam.y); // la caméra du dessin (`draw`) : arrondie
        top = Math.min(top, hero.y - cy);
        low = Math.min(low, view.viewH - (hero.y + hero.h - cy));
        assert.ok(hero.y - cy >= r.ceiling() && hero.y + hero.h - cy <= view.viewH - 24,
          `vue ${view.viewH} px, pas ${steps} : héros à ${(hero.y - cy).toFixed(0)} px du haut, ${(view.viewH - (hero.y + hero.h - cy)).toFixed(0)} px du bas`);
      }
      assert.equal(game.status, 'won', `le robot a fini le niveau (${steps} pas)`);
      assert.ok(top < view.viewH && low < view.viewH, `marges mesurées : ${top.toFixed(0)} en haut, ${low.toFixed(0)} en bas`);
    }
  });
}
