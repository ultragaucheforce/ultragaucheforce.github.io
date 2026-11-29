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

/** Les sauts des quatre prochaines lectures : [jump, jumpPressed] de chacune. */
const jumps = () => Array.from({ length: 4 }, () => {
  const a = input.actions();
  return [a.jump, a.jumpPressed];
});
const tapped = [[true, true], [true, false], [true, false], [false, false]];

test('doigt posé puis levé sur SAUT entre deux lectures : le saut part, tenu trois pas', () => {
  const jump = at('jump');
  finger('pointerdown', 6, jump.x, jump.y);
  finger('pointerup', 6, jump.x, jump.y);
  assert.deepEqual(jumps(), tapped);
});

test('manche poussé en haut puis relâché entre deux lectures : le saut part aussi', () => {
  finger('pointerdown', 7, stick.x, stick.y);
  finger('pointermove', 7, stick.x, stick.y - (ZONES.lift + 4));
  finger('pointerup', 7, stick.x, stick.y - (ZONES.lift + 4));
  assert.deepEqual(jumps(), tapped);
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
  assert.deepEqual(jumps(), [[false, false], [false, false], [false, false], [false, false]]);
});
