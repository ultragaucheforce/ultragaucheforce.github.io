// Le poids des coups, côté client : l'arrêt sur image, le son placé, la tuile qui cède (`src/client/poids.js`).

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadContent } from '../tools/content.mjs';
import { Game } from '../src/sim/game.js';
import { botActions } from '../src/sim/bot.js';
import { HOLD, holdAfter, isTileBreak, stereo } from '../src/client/poids.js';

const { bundle } = loadContent();

test("l'arrêt sur image : 50 ms à la panne, 80 ms quand la ligne cède, 150 ms au boss vaincu", () => {
  assert.equal(holdAfter([{ type: 'down' }], 0, false), 0.05);
  assert.equal(holdAfter([{ type: 'overrun' }], 0, false), 0.08);
  assert.equal(holdAfter([{ type: 'boss', state: 'defeated' }], 0, false), 0.15);
  assert.equal(holdAfter([{ type: 'tier', first: true }], 0, false), 0.12, 'la manif passe un palier pour la première fois');
  assert.equal(holdAfter([{ type: 'tier', first: false }], 0, false), 0, 'un palier déjà atteint ne fige rien');
  assert.equal(holdAfter([{ type: 'boss', state: 'phase' }, { type: 'sfx' }, { type: 'debris', n: 6 }], 0, false), 0);
});

test("les arrêts ne s'additionnent pas : une rafale de pannes garde le plus long en cours", () => {
  const burst = Array.from({ length: 12 }, () => ({ type: 'down' }));
  assert.equal(holdAfter(burst, 0, false), HOLD.down);
  assert.equal(holdAfter([{ type: 'down' }], 0.03, false), HOLD.down, 'un arrêt presque fini repart pour 50 ms, pas plus');
  assert.equal(holdAfter([{ type: 'down' }], 0.12, false), 0.12, 'un arrêt plus long en cours reste tel quel');
  assert.equal(holdAfter([{ type: 'down' }, { type: 'overrun' }], 0, false), HOLD.overrun);
});

test('en « Effets réduits », aucun arrêt sur image', () => {
  assert.equal(holdAfter([{ type: 'boss', state: 'defeated' }], 0, true), 0);
  assert.equal(holdAfter([], 0.1, true), 0);
});

test("le son placé : à gauche, au milieu, à droite de la caméra, et moitié moins fort hors de l'écran", () => {
  assert.deepEqual(stereo(200, 0, 400), { pan: 0, volume: 1 });
  assert.deepEqual(stereo(0, 0, 400), { pan: -1, volume: 1 });
  assert.deepEqual(stereo(300, 0, 400), { pan: 0.5, volume: 1 });
  assert.deepEqual(stereo(1000, 100, 400), { pan: 1, volume: 0.5 });
  assert.deepEqual(stereo(50, 100, 400), { pan: -1, volume: 0.5 });
});

// Le robot casse 150 à 250 tuiles par minute : l'événement de la casse est bien celui-là, et la limite de répétition
// d'`audio.play` (40 ms par bruitage, un pas de 1/60 s par image) n'en laisse passer qu'une part, sans bourdonnement.
test('une tuile qui cède : un son par tuile cassée, jamais plus de 15 par seconde après la limite de répétition', () => {
  for (const id of ['millevaches', 'bismillah']) {
    const game = new Game(bundle, id, { seed: 11, invincible: true });
    const bot = {};
    let breaks = 0;
    let lastPlayed = -1;
    const played = [];
    for (let i = 0; i < 60 * 60 && game.status === 'playing'; i++) {
      game.step(botActions(game, bot));
      for (const e of game.events.splice(0)) {
        if (!isTileBreak(e)) continue;
        breaks++;
        if (game.time - lastPlayed < 0.04) continue;
        lastPlayed = game.time;
        played.push(game.time);
      }
    }
    assert.equal(breaks, game.stats.tiles, `${id} : chaque tuile cassée, et elle seule, fait son bruit`);
    assert.ok(breaks > 20, `${id} : le robot casse du décor (${breaks})`);
    const peak = Math.max(...played.map((t) => played.filter((u) => u >= t && u < t + 1).length));
    assert.ok(peak <= 15, `${id} : ${peak} sons de tuile dans la seconde la plus chargée`);
  }
});
