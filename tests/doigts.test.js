// Les doigts : un pouce posé reste suivi d'un écran à l'autre (carton d'un camarade, pause, « Recommencer »),
// et celui qu'on lève entre-temps ne reste pas appuyé ; un appui bref sur SAUT ou SPÉ compte même levé avant d'être lu.

import { test } from 'node:test';
import assert from 'node:assert/strict';

/** Un navigateur réduit à ce que lit `Input` : les écouteurs de la fenêtre, et une surface tactile qui a les siens. */
function browser() {
  const listeners = { window: {}, pad: {} };
  const on = (bag) => (type, fn, capture = false) => (bag[type] ||= []).push({ fn, capture });
  const element = () => ({
    style: { setProperty() {} }, classList: { toggle() {}, contains: () => false }, dataset: {},
    querySelector: () => element(), querySelectorAll: () => [], addEventListener() {},
  });
  const pad = { ...element(), addEventListener: on(listeners.pad), setPointerCapture() {} };
  Object.assign(globalThis, {
    addEventListener: on(listeners.window),
    removeEventListener() {},
    document: { body: element(), documentElement: element(), addEventListener() {} },
    innerWidth: 800, innerHeight: 450,
  });
  /**
   * Un événement de pointeur. `onPad` : le doigt est sur la surface tactile, l'événement la traverse puis remonte à la
   * fenêtre ; sinon (surface cachée sous un carton ou une pause), seule la fenêtre le reçoit.
   */
  const fire = (type, data, onPad) => {
    const e = { type, pointerType: 'touch', preventDefault() {}, ...data };
    const all = listeners.window[type] || [];
    for (const { fn } of all.filter((l) => l.capture)) fn(e);
    if (onPad) for (const { fn } of listeners.pad[type] || []) fn(e);
    for (const { fn } of all.filter((l) => !l.capture)) fn(e);
  };
  const finger = (type, id, x, y, onPad = true) => fire(type, { pointerId: id, clientX: x, clientY: y }, onPad);
  const key = (type, code) => fire(type, { code, repeat: false }, false);
  return { pad, finger, key };
}

const { pad, finger, key } = browser();
const { Input, ZONES } = await import('../src/client/input.js');
const { TILE } = await import('../src/sim/world.js');
const { flat, play, settle } = await import('./sim/helpers.js');
const input = new Input(pad);
input.active = true;
/** Ce que main.js fait à chaque changement d'écran (`setMode`) : `'playing'`, `'card'`, `'paused'`… */
const screen = (mode) => {
  input.release(false);
  input.active = mode === 'playing';
  input.card = mode === 'card';
};
const at = (action) => {
  const t = ZONES.targets.find((z) => z.action === action);
  return { x: t.x * innerWidth, y: t.y * innerHeight };
};
const stick = { x: ZONES.stick.x * innerWidth, y: ZONES.stick.y * innerHeight };

test('pouce gauche poussé à droite, tenu à travers le carton d’un camarade : il avance dès la reprise', () => {
  finger('pointerdown', 1, stick.x, stick.y);
  finger('pointermove', 1, stick.x + 30, stick.y);
  assert.equal(input.actions().right, true);
  screen('card');
  screen('playing');
  finger('pointermove', 1, stick.x + 31, stick.y); // le pouce tenu bouge à peine
  assert.equal(input.actions().right, true, 'sans lever ni reposer le pouce');
  finger('pointerup', 1, stick.x + 31, stick.y);
  assert.equal(input.actions().right, false);
});

test('pouce droit tenu sur LANCER à travers le carton : il tire dès la reprise', () => {
  const fire = at('fire');
  finger('pointerdown', 2, fire.x, fire.y);
  assert.equal(input.actions().fire, true);
  screen('card');
  screen('playing');
  finger('pointermove', 2, fire.x + 1, fire.y);
  assert.equal(input.actions().fire, true);
  finger('pointerup', 2, fire.x + 1, fire.y);
  assert.equal(input.actions().fire, false);
});

test('pouce levé pendant le carton, surface tactile cachée : il ne reste pas appuyé à la reprise', () => {
  finger('pointerdown', 3, stick.x, stick.y);
  finger('pointermove', 3, stick.x + 30, stick.y);
  assert.equal(input.actions().right, true);
  screen('card');
  finger('pointerup', 3, stick.x + 30, stick.y, false); // levé sur le carton : seule la fenêtre l'entend
  screen('playing');
  assert.equal(input.actions().right, false);
});

test('pouce tenu à travers la pause, puis « Recommencer » : il compte encore', () => {
  finger('pointerdown', 4, stick.x, stick.y);
  finger('pointermove', 4, stick.x + 30, stick.y);
  screen('paused');
  finger('pointermove', 4, stick.x + 32, stick.y, false); // il bouge sous la pause : toujours suivi
  screen('playing'); // « Recommencer »
  assert.equal(input.actions().right, true);
  finger('pointercancel', 4, stick.x + 32, stick.y, false); // le navigateur reprend le geste : le doigt est oublié
  assert.equal(input.actions().right, false);
});

test('un doigt inconnu qui bouge sur la fenêtre ne fait rien', () => {
  finger('pointermove', 9, stick.x + 30, stick.y, false);
  assert.deepEqual(Object.entries(input.actions()).filter(([, on]) => on), []);
});

test('la page perd la main : les doigts sont relâchés, comme les touches', () => {
  finger('pointerdown', 5, stick.x, stick.y);
  finger('pointermove', 5, stick.x + 30, stick.y);
  input.release();
  assert.equal(input.actions().right, false);
  finger('pointermove', 5, stick.x + 31, stick.y);
  assert.equal(input.actions().right, false, 'oublié jusqu’à un nouvel appui');
  finger('pointerup', 5, stick.x + 31, stick.y);
});

/** « Appui bref = saut utile » : au pouce, un appui sur le saut compte au moins 10 pas (167 ms), depuis le décollage. */
const tapped = [[true, true], ...Array(9).fill([true, false]), [false, false]];
/** Les sauts des `n` prochaines lectures : [jump, jumpPressed] de chacune. */
const jumps = (n = tapped.length) => Array.from({ length: n }, () => {
  const a = input.actions();
  return [a.jump, a.jumpPressed];
});

test('doigt posé puis levé sur SAUT entre deux lectures : le saut part, tenu 167 ms', () => {
  const jump = at('jump');
  finger('pointerdown', 6, jump.x, jump.y);
  finger('pointerup', 6, jump.x, jump.y);
  assert.deepEqual(jumps(), tapped);
});

test('manche poussé en haut puis relâché entre deux lectures : le saut part aussi, tenu 167 ms', () => {
  finger('pointerdown', 7, stick.x, stick.y);
  finger('pointermove', 7, stick.x, stick.y - (ZONES.lift + 4));
  finger('pointerup', 7, stick.x, stick.y - (ZONES.lift + 4));
  assert.deepEqual(jumps(), tapped);
});

test('SAUT lu tenu à un pas, puis levé : tenu 167 ms aussi, comme un appui plus bref', () => {
  const jump = at('jump');
  finger('pointerdown', 11, jump.x, jump.y);
  const first = input.actions();
  finger('pointerup', 11, jump.x, jump.y);
  assert.deepEqual([[first.jump, first.jumpPressed], ...jumps(tapped.length - 1)], tapped);
});

test('SAUT tenu plus de 167 ms : le saut reste tenu tant que le doigt est posé, puis se relâche', () => {
  const jump = at('jump');
  finger('pointerdown', 12, jump.x, jump.y);
  const held = jumps(15);
  finger('pointerup', 12, jump.x, jump.y);
  assert.ok(held.every(([on]) => on), '15 pas tenus');
  assert.deepEqual(jumps(2), [[false, false], [false, false]], 'levé : relâché au pas suivant');
});

test('dans la partie : un tap bref sur SAUT, en courant au manche, passe un muret de deux tuiles', () => {
  // Le héros d'essai saute 3,2 tuiles ; le muret, deux tuiles, est à la colonne 10.
  const game = settle(play(flat({ draw: (put, ground) => { put(ground, 10, 'A'); put(ground - 1, 10, 'A'); } })));
  const wall = 10 * TILE;
  finger('pointerdown', 13, stick.x, stick.y);
  finger('pointermove', 13, stick.x + 30, stick.y); // pouce gauche poussé à droite, tenu
  const jump = at('jump');
  let tapped = false;
  for (let i = 0; i < 240; i++) {
    if (!tapped && game.hero.onGround && game.hero.x + game.hero.w > wall - 14) {
      finger('pointerdown', 14, jump.x, jump.y); // un tap : posé et levé entre deux pas
      finger('pointerup', 14, jump.x, jump.y);
      tapped = true;
    }
    game.step(input.actions(game));
    game.events.splice(0);
  }
  finger('pointerup', 13, stick.x + 30, stick.y);
  assert.ok(tapped);
  assert.ok(game.hero.x > wall + TILE, `il est passé (x = ${game.hero.x.toFixed(0)}, muret de ${wall} à ${wall + TILE})`);
});

/**
 * Le bond d'un tap fait `before` pas avant que le héros, lâché de 40 px, ne touche le sol (`null` : tap au sol, posé).
 * `press` fait le tap : au pouce sur SAUT, ou au clavier.
 */
function bondAfterTap(before, press) {
  const game = settle(play(flat()));
  const ground = game.hero.y;
  input.release();
  input.actions(game);
  if (before !== null) {
    game.hero.y -= 40;
    game.hero.onGround = false;
    // Une chute à blanc pour savoir à quel pas il se pose.
    const dry = settle(play(flat()));
    dry.hero.y -= 40;
    dry.hero.onGround = false;
    let land = 0;
    while (!dry.hero.onGround) { dry.step({}); land++; }
    for (let i = 0; i < land - before; i++) game.step(input.actions(game));
  }
  press();
  let top = ground;
  for (let i = 0; i < 90; i++) {
    game.step(input.actions(game));
    game.events.splice(0);
    if (before === null || i >= before) top = Math.min(top, game.hero.y);
  }
  return ground - top;
}
const thumbTap = () => {
  const jump = at('jump');
  finger('pointerdown', 15, jump.x, jump.y);
  finger('pointerup', 15, jump.x, jump.y);
};

test('un tap au pouce fait juste avant d’atterrir donne le même bond qu’au sol, à un pas près', () => {
  const onGround = bondAfterTap(null, thumbTap);
  // La simulation retient un saut demandé 0,12 s avant d'atterrir : jusqu'à 7 pas.
  for (let k = 1; k <= 7; k++) {
    const h = bondAfterTap(k, thumbTap);
    assert.ok(Math.abs(h - onGround) <= 2.5, `tap ${k} pas avant d'atterrir : ${h.toFixed(1)} px, au sol ${onGround.toFixed(1)} px`);
  }
});

test('au clavier, rien ne change : un tap avant d’atterrir garde sa mémoire de trois pas', () => {
  const tapKey = () => {
    key('keydown', 'Space');
    key('keyup', 'Space');
  };
  const onGround = bondAfterTap(null, tapKey);
  assert.ok(bondAfterTap(3, tapKey) < onGround - 5, 'tapé 3 pas avant d’atterrir, le saut est plus court qu’au sol');
});

test('au clavier, rien ne change : Espace tapée entre deux lectures tient trois pas', () => {
  key('keydown', 'Space');
  key('keyup', 'Space');
  assert.deepEqual(jumps(4), [[true, true], [true, false], [true, false], [false, false]]);
});

test('SPÉ touchée puis levée entre deux lectures : la spéciale part une fois', () => {
  const special = at('special');
  finger('pointerdown', 8, special.x, special.y);
  finger('pointerup', 8, special.x, special.y);
  assert.deepEqual([input.actions().special, input.actions().special], [true, false]);
});

test('un appui sur SAUT fait sous un carton ne part pas en jeu', () => {
  screen('card');
  const jump = at('jump');
  finger('pointerdown', 10, jump.x, jump.y);
  finger('pointerup', 10, jump.x, jump.y);
  key('keydown', 'Space');
  key('keyup', 'Space');
  screen('playing');
  assert.deepEqual(jumps(), Array(tapped.length).fill([false, false]));
});
