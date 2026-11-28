// La caméra verticale : posée pendant un saut, qui regarde en bas en chute, et le héros toujours loin des bords.
// Un `Renderer` sans canevas : seules `snap`, `target` et `follow` servent, comme dans la boucle de main.js.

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
const PHONE = { viewW: 507, viewH: 234, anchor: 0.58 };
const DESK = { viewW: 360, viewH: 225, anchor: 0.62 };

function camera(view) {
  const r = Object.create(Renderer.prototype);
  return Object.assign(r, { ...view, cam: { x: 0, y: 0 } });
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

for (const id of ['chaine-info', 'bismillah']) {
  test(`une partie entière du robot dans « ${id} » : le héros jamais à moins de 24 px du haut ou du bas de la vue`, () => {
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
        // Comme main.js : le carton d'un camarade libéré se ferme sur la caméra arrivée.
        if (game.events.some((e) => e.type === 'heroCard')) Object.assign(r.cam, r.target(game));
        game.events.length = 0;
        const { hero } = game;
        if (hero.dead) continue;
        const cy = Math.round(r.cam.y); // la caméra du dessin (`draw`) : arrondie
        top = Math.min(top, hero.y - cy);
        low = Math.min(low, view.viewH - (hero.y + hero.h - cy));
        assert.ok(hero.y - cy >= 24 && hero.y + hero.h - cy <= view.viewH - 24,
          `vue ${view.viewH} px, pas ${steps} : héros à ${(hero.y - cy).toFixed(0)} px du haut, ${(view.viewH - (hero.y + hero.h - cy)).toFixed(0)} px du bas`);
      }
      assert.equal(game.status, 'won', `le robot a fini le niveau (${steps} pas)`);
      assert.ok(top < view.viewH && low < view.viewH, `marges mesurées : ${top.toFixed(0)} en haut, ${low.toFixed(0)} en bas`);
    }
  });
}
