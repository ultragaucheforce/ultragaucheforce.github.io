// Le clavier : une touche tenue reste tenue d'un écran à l'autre (carton de héros, pause), seule ou avec d'autres.

import { test } from 'node:test';
import assert from 'node:assert/strict';

/** Un navigateur réduit à ce que lit `Input` : les écouteurs de la fenêtre, et des éléments qui ne font rien. */
function browser() {
  const listeners = {};
  const element = () => ({
    style: { setProperty() {} }, classList: { toggle() {}, contains: () => false },
    querySelector: () => element(), querySelectorAll: () => [], addEventListener() {},
  });
  Object.assign(globalThis, {
    // Sur la fenêtre : d'abord les écouteurs de capture, puis les autres, chacun dans l'ordre où il a été posé.
    addEventListener: (type, fn, capture = false) => (listeners[type] ||= []).push({ fn, capture }),
    removeEventListener: (type, fn) => (listeners[type] = (listeners[type] || []).filter((l) => l.fn !== fn)),
    document: { body: element(), documentElement: element(), addEventListener() {} },
    innerWidth: 800, innerHeight: 450,
  });
  const fire = (type, code, repeat = false) => {
    let stopped = false;
    const e = { code, repeat, preventDefault() {}, stopPropagation: () => (stopped = true) };
    const all = listeners[type] || [];
    for (const { fn } of [...all.filter((l) => l.capture), ...all.filter((l) => !l.capture)]) if (!stopped) fn(e);
  };
  return {
    down: (code) => fire('keydown', code),
    repeat: (code) => fire('keydown', code, true),
    up: (code) => fire('keyup', code),
    blur: () => fire('blur'),
  };
}

const keys = browser();
const { Input } = await import('../src/client/input.js');
const input = new Input(globalThis.document.body);
input.active = true;
/** Ce que main.js fait à chaque changement d'écran (`setMode`) : `'playing'`, `'card'`, `'paused'`… */
const screen = (mode) => {
  input.release(false);
  input.active = mode === 'playing';
  input.card = mode === 'card';
};
const held = () => Object.entries(input.actions()).filter(([a, on]) => on && a !== 'jumpPressed').map(([a]) => a).sort();

test('droite et haut tenus pendant le carton d’un camarade libéré : toujours tenus au retour en jeu', () => {
  keys.down('ArrowRight');
  keys.down('ArrowUp');
  assert.deepEqual(held(), ['jump', 'right', 'up']);
  screen('card'); // le carton
  screen('playing'); // « Continuer »
  assert.deepEqual(held(), ['jump', 'right', 'up'], 'ni relâcher ni réappuyer');
  keys.up('ArrowRight');
  keys.up('ArrowUp');
  assert.deepEqual(held(), []);
});

test('une touche relâchée sous le carton ne reste pas enfoncée', () => {
  keys.down('ArrowLeft');
  screen('card');
  keys.up('ArrowLeft');
  screen('playing');
  assert.deepEqual(held(), []);
});

test('Entrée enfoncée sur un menu, encore tenue quand la partie part : pas de tract', () => {
  screen('paused'); // le carton d'ouverture
  keys.down('Enter'); // « C'est parti »
  screen('playing');
  keys.repeat('Enter');
  keys.repeat('Enter');
  assert.deepEqual(held(), [], 'ni l’appui du menu ni ses répétitions');
  keys.up('Enter');
  keys.down('Enter'); // relâchée puis réappuyée en jeu : elle tire
  assert.deepEqual(held(), ['fire']);
  keys.up('Enter');
});

// « Les directions repartent » : ← → ↓ (et Q D S) enfoncées en pause ou sur le carton d'ouverture comptent dès la reprise.
test('une direction enfoncée en pause, encore tenue à la reprise, compte aussitôt', () => {
  for (const [code, action] of [['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowDown', 'down'], ['KeyA', 'left'], ['KeyD', 'right'], ['KeyS', 'down']]) {
    screen('paused');
    keys.down(code);
    keys.repeat(code);
    screen('playing');
    assert.deepEqual(held(), [action], `${code}, sans relâcher ni réappuyer`);
    keys.up(code);
    assert.deepEqual(held(), [], `${code} relâchée`);
  }
});

test('une direction enfoncée sur le carton d’ouverture, tenue à « C’est parti » : le héros part, sans tract', () => {
  screen('paused'); // le carton d'ouverture
  keys.down('ArrowRight');
  keys.down('Enter'); // « C'est parti »
  screen('playing');
  keys.repeat('Enter');
  assert.deepEqual(held(), ['right']);
  keys.up('ArrowRight');
  keys.up('Enter');
});

test('une direction enfoncée en pause puis relâchée avant la reprise ne reste pas enfoncée', () => {
  screen('paused');
  keys.down('ArrowRight');
  keys.up('ArrowRight');
  screen('playing');
  assert.deepEqual(held(), []);
});

test('saut, tir et spéciale enfoncés en pause ne comptent qu’une fois relâchés et réappuyés', () => {
  for (const code of ['Space', 'ArrowUp', 'KeyW', 'Enter', 'KeyJ', 'KeyX', 'KeyK', 'KeyC', 'ShiftLeft']) {
    screen('paused');
    keys.down(code);
    keys.repeat(code);
    screen('playing');
    keys.repeat(code);
    const on = Object.entries(input.actions()).filter(([, v]) => v).map(([a]) => a);
    assert.deepEqual(on, [], `${code} : rien ne part`);
    keys.up(code);
    keys.down(code);
    assert.ok(held().length > 0, `${code} relâchée puis réappuyée en jeu : elle compte`);
    keys.up(code);
    for (let i = 0; i < 4; i++) input.actions(); // l'appui noté et sa mémoire de trois pas s'écoulent
  }
  assert.deepEqual(held(), []);
});

test('une touche enfoncée sous le carton d’un camarade, encore tenue quand il se ferme, compte aussitôt', () => {
  screen('card');
  keys.down('ArrowRight'); // dans le premier instant du carton, avant qu'il n'écoute les touches
  // Le carton écoute ensuite (herocard.js) : la touche qui le ferme, il la garde pour lui.
  const swallow = (e) => e.stopPropagation();
  globalThis.addEventListener('keydown', swallow, true);
  keys.down('ArrowUp');
  globalThis.removeEventListener('keydown', swallow);
  screen('playing');
  assert.deepEqual(held(), ['jump', 'right', 'up'], 'sans relâcher ni réappuyer');
  keys.up('ArrowRight');
  keys.up('ArrowUp');
  assert.deepEqual(held(), []);
});

test('la page perd la main : tout est relâché, puis la répétition reprend la touche tenue', () => {
  keys.down('ArrowRight');
  keys.blur();
  assert.deepEqual(held(), []);
  keys.repeat('ArrowRight');
  assert.deepEqual(held(), ['right']);
  keys.up('ArrowRight');
});

test('Échap et P tenus ne basculent la pause qu’une fois', () => {
  let pauses = 0;
  let backs = 0;
  input.onPause = () => pauses++;
  input.onBack = () => backs++;
  keys.down('KeyP');
  keys.repeat('KeyP');
  keys.repeat('KeyP');
  keys.down('Escape');
  keys.repeat('Escape');
  assert.equal(pauses, 1);
  assert.equal(backs, 1);
  assert.deepEqual(held(), []);
});

/** Les sauts des quatre prochaines lectures : [jump, jumpPressed] de chacune. */
const jumps = () => Array.from({ length: 4 }, () => {
  const a = input.actions();
  return [a.jump, a.jumpPressed];
});
const tapped = [[true, true], [true, false], [true, false], [false, false]];
const none = [[false, false], [false, false], [false, false], [false, false]];

test('Espace enfoncée puis relâchée entre deux lectures : le saut part, tenu trois pas', () => {
  screen('playing');
  keys.down('Space');
  keys.up('Space');
  assert.deepEqual(jumps(), tapped);
});

test('K tapée entre deux lectures : la spéciale part une fois', () => {
  keys.down('KeyK');
  keys.up('KeyK');
  assert.deepEqual([input.actions().special, input.actions().special], [true, false]);
});

test('Espace tapée en pause, ou sous un carton : pas de saut à la reprise', () => {
  for (const mode of ['paused', 'card']) {
    screen(mode);
    keys.down('Space');
    keys.up('Space');
    screen('playing');
    assert.deepEqual(jumps(), none, mode);
  }
});

test('un saut tapé juste avant la pause ne part pas à la reprise', () => {
  screen('playing');
  keys.down('Space');
  keys.up('Space');
  screen('paused');
  screen('playing');
  assert.deepEqual(jumps(), none);
});

// La manette : une manette standard, lue par `navigator.getGamepads()`.
const pad = { buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0, 0, 0] };
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [pad] }, configurable: true });
Object.assign(globalThis.document, { querySelector: () => null, querySelectorAll: () => [] });
const press = (i, on) => (pad.buttons[i].pressed = on);

test('manette : Start enfoncé puis relâché pendant un arrêt sur image ouvre la pause une fois', () => {
  screen('playing');
  let pauses = 0;
  input.onPause = () => pauses++;
  input.poll();
  press(9, true);
  input.poll();
  input.poll();
  press(9, false);
  input.poll();
  assert.equal(pauses, 1);
});

test('manette : A enfoncé puis relâché pendant un arrêt sur image : le saut part au pas suivant', () => {
  screen('playing');
  input.poll();
  press(0, true);
  input.poll();
  press(0, false);
  input.poll();
  assert.deepEqual(jumps(), tapped);
});

test('manette : A ou B qui servent dans un menu ne partent pas en jeu', () => {
  input.onPause = () => {};
  for (const button of [0, 1]) {
    screen('paused');
    input.pollMenu();
    press(button, true); // « Reprendre » (A), ou retour (B)
    input.pollMenu();
    screen('playing');
    input.poll();
    assert.deepEqual(jumps(), none, `bouton ${button} tenu à la reprise`);
    assert.equal(input.actions().special, false, `bouton ${button} tenu à la reprise`);
    press(button, false);
    input.poll();
    assert.deepEqual(jumps(), none, `bouton ${button} relâché`);
    assert.equal(input.actions().special, false, `bouton ${button} relâché`);
  }
});

test('manette : A tenu à travers la pause ne refait pas sauter à la reprise', () => {
  screen('playing');
  press(0, true);
  assert.equal(input.actions().jump, true);
  screen('paused');
  input.pollMenu();
  screen('playing');
  const again = input.actions();
  assert.deepEqual([again.jump, again.jumpPressed], [true, false], 'tenu, pas un nouvel appui');
  press(0, false);
  input.actions();
});
