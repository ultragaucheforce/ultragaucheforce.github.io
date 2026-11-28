// Fin de niveau, « Game over », premier menu tenu debout et mots d'arme : ce que ces écrans montrent,
// sans navigateur. Un faux document suffit : on vérifie ce qui est construit, pas son allure (les captures la montrent).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadContent } from '../tools/content.mjs';
import { upgrade, fold } from '../src/client/save.js';
import { allCards, cardKey } from '../src/client/collection.js';
import { buriedWords } from '../src/client/render.js';

const { bundle } = loadContent();

class Text {
  constructor(text) { this.textContent = String(text); }
}

/** Juste assez de DOM pour construire un écran et toucher ses boutons. */
class Element {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.className = '';
    this.style = {};
    this.attributes = {};
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener() {}
  remove() {}
  append(...nodes) {
    for (const n of nodes) this.children.push(n instanceof Element || n instanceof Text ? n : new Text(n));
  }
  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  focus() { globalThis.document.activeElement = this; }
  click() { this.onclick?.(); }
  * nodes() {
    for (const c of this.children) {
      if (!(c instanceof Element)) continue;
      yield c;
      yield* c.nodes();
    }
  }
  /** Les morceaux de texte, chacun à part : « Game over » et la phrase suivante ne se collent pas. */
  * texts() {
    for (const c of this.children) {
      if (c instanceof Text) yield c.textContent;
      else yield* c.texts();
    }
  }
  querySelectorAll(selector) {
    const [tag, ...cls] = selector.split('.');
    return [...this.nodes()].filter((n) => (!tag || n.tagName === tag.toUpperCase()) && cls.every((c) => n.className.split(' ').includes(c)));
  }
  querySelector(selectors) {
    for (const s of selectors.split(',')) {
      const found = this.querySelectorAll(s.trim())[0];
      if (found) return found;
    }
    return null;
  }
}

const words = (root) => [...root.texts()].flatMap((t) => t.split(/\s+/)).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

async function screens({ pivote = false, heroes = true, testing = false } = {}) {
  const html = new Element('html');
  html.classList = { contains: (name) => pivote && name === 'pivote' };
  globalThis.document = { createElement: (tag) => new Element(tag), body: new Element('body'), documentElement: html, activeElement: null };
  const { Screens } = await import('../src/client/ui.js');
  const save = upgrade(null);
  const root = new Element('div');
  const go = new Proxy({ playing: () => false, device: () => 'clavier', testing: () => testing }, { get: (o, k) => o[k] || (() => {}) });
  // Le menu dessine des héros sur un canevas, que ce faux document n'a pas : sans héros pour lui.
  const ui = new Screens(root, { bundle: heroes ? bundle : { ...bundle, heros: {} }, save, audio: { play() {} }, go });
  return { ui, root, save };
}

const key = (c) => cardKey(c);
const signs = allCards(bundle).filter((c) => c.kind === 'pancartes').slice(0, 7);
const others = allCards(bundle).filter((c) => c.kind !== 'pancartes').slice(0, 62);
const level = Object.values(bundle.niveaux)[0];

test('fin de niveau : la rangée ne garde que les pancartes ; le reste tient en un bouton qui ouvre la Collection', async () => {
  const { ui, root } = await screens();
  const args = { level, hurt: 9, seed: 3, time: 70, crowd: 164, best: 0, won: [...others, ...signs].map(key), next: 'rond-point' };
  ui.end(args);
  const row = root.querySelector('div.debloquees');
  assert.equal(row.querySelectorAll('button').length, signs.length, 'une pancarte levée par pancarte débloquée, rien d’autre');
  assert.equal(root.querySelectorAll('button.carte-mini').length, 0, 'plus de carte dans la rangée');
  const raised = row.querySelectorAll('button.pancarte-levee');
  raised.forEach((sign, i) => {
    const { item } = signs[i];
    assert.equal(sign.querySelector('span.texte').textContent, item.texte, 'le texte entier, tel qu’il est écrit');
    assert.equal(sign.querySelector('span.lieu').textContent, item.credit.split(' — ')[0], 'où et quand on l’a vue');
    assert.ok(sign.querySelector('span.manche'), 'sur un manche');
    assert.equal(sign.querySelectorAll('b.etoiles').length, item.rarete > 0 ? 1 : 0, 'la rareté, en étoiles');
    assert.match(sign.title, /^Pancarte .+ débloquée$/, 'une pancarte débloquée, jamais une carte');
  });
  const more = root.querySelector('button.plus-collection');
  assert.equal(more.textContent, '+ 62 dans la Collection');
  assert.equal(root.querySelector('span.groupe').textContent, '7 pancartes débloquées');
  // Le bouton ouvre la Collection sur le rayon de la première carte ; « ← Retour » rend la fin de niveau.
  const opened = [];
  ui.collection = (shelf, o) => opened.push([shelf, o]);
  more.click();
  assert.equal(opened[0][0], others[0].shelf);
  root.replaceChildren();
  opened[0][1].back();
  assert.equal(globalThis.document.activeElement.textContent, '+ 62 dans la Collection', 'au retour, le clavier revient sur le bouton qui l’a ouverte');
  ui.end(args);
  assert.equal(globalThis.document.activeElement.textContent, 'Niveau suivant', 'à l’arrivée, le bouton qui fait avancer a la main');
});

test('fin de niveau sans pancarte : le bouton de la Collection seul ; sans rien de débloqué : ni l’un ni l’autre', async () => {
  const { ui, root } = await screens();
  ui.end({ level, hurt: 2, seed: 1, time: 50, crowd: 80, won: others.slice(0, 3).map(key) });
  assert.equal(root.querySelector('button.plus-collection').textContent, '+ 3 dans la Collection');
  assert.equal(root.querySelector('div.debloquees'), null);
  ui.end({ level, hurt: 2, seed: 1, time: 50, crowd: 80, won: [] });
  assert.equal(root.querySelector('button.plus-collection'), null);
});

test('fin de niveau au téléphone : le décompte des automates en une ligne, le détail reste ailleurs', async () => {
  const { injuryLine } = await import('../src/client/ui.js');
  assert.equal(injuryLine(['9 blessés légers', '1 arrêt de travail'], ['« se tord la cheville en chutant du fourgon »', '« fesse gauche »']),
    'dont 9 blessés légers. « fesse gauche ».', 'la plus courte des blessures citées');
  assert.equal(injuryLine(['1 blessé léger'], []), 'dont 1 blessé léger.');
  const { ui, root } = await screens();
  ui.end({ level, hurt: 9, seed: 5, time: 70, crowd: 100, won: [] });
  const notice = root.querySelector('article.annonce');
  assert.ok(notice.querySelector('p.dont') && notice.querySelector('p.fichier'), 'le détail reste écrit, pour les grands écrans');
  assert.match(notice.querySelector('p.en-bref').textContent, /^dont \d+\s\S+/);
});

/** Une partie perdue, réduite à ce que l'écran lit. */
const fakeGame = () => ({
  world: { w: 100 }, // 1 600 pixels
  hero: { x: 792, w: 16 },
  boss: { x: 1440, w: 32, def: { id: 'x', nom: 'X' } },
  props: [{ kind: 'piquet', x: 392, w: 16, on: true }, { kind: 'cage', x: 500, w: 16 }, { kind: 'piquet', x: 1192, w: 16, on: false }],
  crowd: 412,
});

test('Game over : la barre du niveau, ses piquets, le boss au bout et l’endroit de la chute ; lue sans rien changer', async () => {
  const { fallView } = await import('../src/client/ui.js');
  const game = fakeGame();
  const before = JSON.stringify(game);
  const fall = fallView(game, 1200);
  assert.equal(JSON.stringify(game), before, 'l’état de la partie n’est pas touché');
  assert.equal(fall.at, 0.5);
  assert.deepEqual(fall.piquets, [{ x: 0.25, on: true }, { x: 0.75, on: false }]);
  assert.equal(fall.boss.x, 0.91);
  assert.deepEqual([fall.crowd, fall.best], [412, 1200]);
  assert.equal(fallView({ ...game, boss: null, hero: { x: 5000, w: 16 } }).at, 1, 'jamais au-delà du bout');
});

test('Game over : moins de 25 mots, la manif et le record, « Recommencer » a la main', async () => {
  const { fallView } = await import('../src/client/ui.js');
  const { ui, root } = await screens();
  ui.lost(fallView(fakeGame(), 1200));
  assert.ok(words(root) < 25, `${words(root)} mots`);
  assert.equal(globalThis.document.activeElement.textContent, 'Recommencer');
  assert.equal(root.querySelectorAll('button')[0].textContent, 'Recommencer', 'l’action principale vient d’abord');
  assert.deepEqual(root.querySelector('div.secondaires').querySelectorAll('button').map((x) => x.textContent), ['Menu'], 'les autres boutons sur une ligne');
  const bar = root.querySelector('div.parcours');
  assert.equal(bar.querySelectorAll('span.piquet').length, 2);
  assert.equal(bar.querySelectorAll('span.atteint').length, 1, 'le piquet atteint se distingue');
  assert.ok(bar.querySelector('span.boss') && bar.querySelector('span.chute'));
  assert.match(root.querySelector('p.manif-atteinte').textContent, /^✊ 412 dans la manif · Record : 1 200$/);
  const atelier = await screens({ testing: true });
  atelier.ui.lost(fallView(fakeGame(), 0));
  assert.deepEqual(atelier.root.querySelector('div.secondaires').querySelectorAll('button').map((x) => x.textContent),
    ['← Retour à l’édition', 'Menu'], 'dans l’Atelier, le retour à l’édition et le menu côte à côte');
  assert.ok(words(atelier.root) < 25, `Atelier : ${words(atelier.root)} mots`);
  ui.lost(fallView(fakeGame(), 0));
  assert.doesNotMatch(root.textContent, /Record/, 'pas de record : on ne l’écrit pas');
  ui.lost();
  assert.equal(root.querySelector('div.parcours'), null, 'sans partie à lire, l’écran d’avant');
});

test('premier menu tenu debout : le téléphone qui tourne, une seule fois, sans un mot', async () => {
  const flat = await screens({ heroes: false });
  flat.ui.menu();
  assert.equal(flat.root.querySelectorAll('div.tourne-telephone').length, 0, 'en paysage, rien');
  assert.equal(flat.save.tourne, false);
  const standing = await screens({ pivote: true, heroes: false });
  standing.ui.menu();
  const hint = standing.root.querySelectorAll('div.tourne-telephone');
  assert.equal(hint.length, 1);
  assert.equal([...hint[0].texts()].join(''), '', 'sans texte');
  assert.equal(standing.save.tourne, true);
  standing.ui.menu();
  assert.equal(standing.root.querySelectorAll('div.tourne-telephone').length, 0, 'il ne revient pas');
  assert.equal(fold(upgrade(null), { ...upgrade(null), tourne: true }).tourne, true, 'un autre onglet l’a déjà montré');
});

test('mots d’arme : deux mots du même tireur qui se recouvrent, l’ancien s’efface derrière le plus récent', () => {
  const hero = {};
  const other = {};
  const word = (x, age, owner = hero, more = {}) => ({ word: 'DÉSOBÉISSONS !', x, y: 100, w: 12, h: 12, age, owner, ...more });
  const width = (p) => p.word.length * 5;
  const old = word(100, 0.6);
  const fresh = word(110, 0.05);
  const far = word(400, 1.2);
  assert.deepEqual([...buriedWords([old, fresh, far], width)], [old], 'l’ancien seulement ; celui qui est loin reste');
  assert.equal(buriedWords([old, word(110, 0.05, other)], width).size, 0, 'deux tireurs : chacun son mot');
  assert.equal(buriedWords([old, word(110, 0.05, hero, { y: 160 })], width).size, 0, 'pas à la même hauteur');
  assert.equal(buriedWords([old, word(110, 0.05, hero, { upright: -1 })], width).size, 0, 'tiré à la verticale : à part');
  const foe = (x, age) => word(x, age, other, { team: 'ordre', text: 60 });
  assert.equal(buriedWords([foe(100, 0.6), foe(110, 0.05)], width).size, 0, 'un mot d’en face blesse par sa tête : toujours écrit');
  assert.equal(old.x, 100, 'les projectiles ne changent pas');
});
