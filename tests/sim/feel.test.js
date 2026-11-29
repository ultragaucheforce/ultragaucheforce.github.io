// Sensations de jeu : les cibles chiffrées du plan, vérifiées sans navigateur.

import test from 'node:test';
import assert from 'node:assert/strict';
import { flat, play, run, settle } from './helpers.js';
import { DT, Game } from '../../src/sim/game.js';
import { TILE } from '../../src/sim/world.js';
import { loadContent } from '../../tools/content.mjs';

const standing = (opts) => settle(play(flat({ width: 80, height: 16, ...opts })));

/** Saute en tenant le bouton `hold` pas ; renvoie hauteur (tuiles), durée de montée et de chute (s). */
function jump(game, hold) {
  const y0 = game.hero.y;
  let top = y0;
  let apexStep = 0;
  let steps = 0;
  for (let i = 0; i < 120; i++) {
    game.step({ jump: i < hold });
    steps++;
    if (game.hero.y < top - 1e-9) {
      top = game.hero.y;
      apexStep = steps;
    }
    if (i > 2 && game.hero.onGround) break;
  }
  return { height: (y0 - top) / TILE, rise: apexStep * DT, fall: (steps - apexStep) * DT };
}

test('course : 7,5 à 10 tuiles par seconde, atteintes en moins de 0,15 s, arrêt net', () => {
  const game = standing();
  run(game, 8, { right: true }); // 8 pas = 0,133 s
  const speed = game.hero.vx / TILE;
  assert.ok(speed >= 7.5 && speed <= 10, `vitesse ${speed.toFixed(2)} tuiles/s`);
  assert.equal(game.hero.vx, game.hero.def.vitesse, 'pleine vitesse de la fiche');
  run(game, 8, {});
  assert.equal(game.hero.vx, 0, 'arrêt en moins de 0,15 s');
});

test('saut : sommet à la hauteur de la fiche (±0,3 tuile) en 0,30 à 0,40 s, chute plus rapide que la montée', () => {
  const game = standing();
  const { height, rise, fall } = jump(game, 120);
  assert.ok(Math.abs(height - game.hero.def.saut) <= 0.3, `hauteur ${height.toFixed(2)} tuiles pour ${game.hero.def.saut}`);
  assert.ok(rise >= 0.3 && rise <= 0.4, `montée en ${rise.toFixed(3)} s`);
  assert.ok(fall < rise, `chute ${fall.toFixed(3)} s contre montée ${rise.toFixed(3)} s`);
});

test('saut variable : relâcher tôt donne un petit bond', () => {
  const full = jump(standing(), 120).height;
  const tap = jump(standing(), 2).height;
  assert.ok(tap < full - 1, `petit bond ${tap.toFixed(2)} contre ${full.toFixed(2)} tuiles`);
  assert.ok(tap > 0.3, 'un appui bref décolle quand même');
});

test('un saut tapé, tenu trois pas comme le garde `Input`, monte d’au moins 22 px pour aubry', () => {
  // Le vrai Aubry (3,6 tuiles) : la hauteur promise à un appui bref, celle d'un appui de 50 ms.
  const { bundle } = loadContent();
  const game = settle(new Game(bundle, 'essai', { level: flat({ width: 80, height: 16, heros: 'aubry' }), hero: 'aubry', invincible: true }));
  const { height } = jump(game, 3);
  assert.ok(height * TILE >= 22, `bond de ${(height * TILE).toFixed(1)} px`);
});

/** Plateforme surélevée à gauche : le héros part du haut et peut en tomber. */
const ledge = () => standing({
  draw: (put, ground) => {
    put(ground, 2, '.');
    put(ground - 5, 0, 'A'.repeat(10));
    put(ground - 6, 2, 'D');
  },
});

/** Marche jusqu'à quitter le bord ; renvoie la partie au premier pas en l'air. */
function walkOff() {
  const game = ledge();
  for (let i = 0; i < 200 && game.hero.onGround; i++) game.step({ right: true });
  assert.ok(!game.hero.onGround, 'le héros a quitté le bord');
  return game;
}

test('temps du coyote : on peut encore sauter 0,1 s après avoir quitté un bord, pas plus tard', () => {
  const soon = walkOff();
  run(soon, 3, {});
  soon.step({ jump: true });
  assert.ok(soon.hero.vy < 0, 'saut accepté 4 pas après le bord');

  const late = walkOff();
  run(late, 9, {});
  late.step({ jump: true });
  assert.ok(late.hero.vy > 0, 'saut refusé 10 pas après le bord');
});

test('tampon de saut : un saut demandé 0,12 s avant d’atterrir part à l’atterrissage', () => {
  const probe = walkOff();
  let fallSteps = 0;
  while (!probe.hero.onGround && fallSteps < 200) {
    probe.step({});
    fallSteps++;
  }
  const landing = (pressBefore) => {
    const game = walkOff();
    for (let i = 0; i < fallSteps + 6; i++) game.step({ jump: i === fallSteps - pressBefore });
    return game.hero;
  };
  assert.ok(!landing(4).onGround, 'appui 4 pas avant le sol : le héros rebondit');
  assert.ok(landing(14).onGround, 'appui 14 pas avant le sol : oublié, le héros reste posé');
});

test('chute : jamais plus de 15 pixels par pas', () => {
  const game = play(flat({
    width: 20, height: 60,
    draw: (put, ground) => {
      put(ground, 2, '.');
      put(1, 2, 'D');
    },
  }));
  let fastest = 0;
  let before = game.hero.y;
  for (let i = 0; i < 300 && !game.hero.onGround; i++) {
    game.step({});
    fastest = Math.max(fastest, game.hero.y - before);
    before = game.hero.y;
  }
  assert.ok(game.hero.onGround, 'le héros finit par atterrir');
  assert.ok(fastest > 6 && fastest < 15, `chute la plus rapide : ${fastest.toFixed(2)} px par pas`);
});

test('grimpe : accroché à un mur on glisse lentement, et des sauts répétés font passer un mur de 8 tuiles', () => {
  const wall = (put, ground) => {
    for (let row = ground - 7; row <= ground; row++) put(row, 10, 'A');
  };
  const game = standing({ draw: wall });
  const top = (15 - 1 - 7) * TILE; // rangée du haut du mur, en pixels
  let passed = false;
  let rebounds = 0; // `climbed` : vrai au pas d'un rebond contre le mur (la consigne du tuto « grimper » l'attend)
  for (let i = 0; i < 600 && !passed; i++) {
    game.step({ right: true, jump: i % 9 < 6 });
    if (game.hero.climbed) rebounds++;
    passed = game.hero.x > 11 * TILE;
  }
  assert.ok(passed, `mur franchi (héros en x=${game.hero.x.toFixed(0)}, y=${game.hero.y.toFixed(0)}, sommet=${top})`);
  assert.ok(rebounds >= 3, `des rebonds contre le mur : ${rebounds}`);
  const jumper = standing({});
  let flat = 0;
  for (let i = 0; i < 120; i++) {
    jumper.step({ right: true, jump: i % 30 < 20 });
    if (jumper.hero.climbed) flat++;
  }
  assert.equal(flat, 0, 'un saut du sol n’est pas un rebond');

  const slider = standing({ draw: wall });
  run(slider, 80, (i) => ({ right: true, jump: i % 9 < 6 })); // rejoint le mur et monte un peu
  assert.ok(!slider.hero.onGround, 'le héros est en l’air contre le mur');
  const before = slider.hero.y;
  run(slider, 20, { right: true }); // puis se laisse glisser
  const perStep = (slider.hero.y - before) / 20;
  assert.equal(slider.hero.onWall, 1, 'accroché au mur de droite');
  assert.ok(perStep > 0 && perStep < 1.2, `glissade de ${perStep.toFixed(2)} px par pas`);
});

test('un sol détruit fait tomber le héros au pas suivant', () => {
  const game = standing({
    draw: (put, ground) => {
      put(ground, 2, '.');
      put(ground - 3, 0, 'PPPP');
      put(ground - 4, 2, 'D');
    },
  });
  const tx = Math.floor((game.hero.x + game.hero.w / 2) / TILE);
  const ty = Math.floor((game.hero.y + game.hero.h + 1) / TILE);
  for (let x = 0; x < 4; x++) game.world.damage(x, ty, 9);
  assert.ok(game.world.solid(tx, ty), 'les dégâts attendent la fin du pas');
  run(game, 3);
  assert.ok(!game.world.solid(tx, ty), 'planche détruite');
  assert.ok(!game.hero.onGround && game.hero.vy > 0, 'le héros tombe');
});

/** Vrai si la boîte du héros recouvre une tuile pleine : la correction de coin ne doit jamais l'y mettre. */
const inside = (game) => {
  const { hero, world } = game;
  for (let ty = Math.floor(hero.y / TILE); ty <= Math.floor((hero.y + hero.h - 0.001) / TILE); ty++) {
    for (let tx = Math.floor(hero.x / TILE); tx <= Math.floor((hero.x + hero.w - 0.001) / TILE); tx++) {
      if (world.solid(tx, ty)) return true;
    }
  }
  return false;
};

/** Saut tenu sous un coin de plafond (tuile à 2 rangées au-dessus du sol, colonne 8) que la tête frôle de `graze` px. */
function cornerJump(graze) {
  const game = standing({ draw: (put, ground) => put(ground - 2, 8, 'AAAA') });
  game.hero.x = 8 * TILE - game.hero.w + graze;
  game.hero.vx = 0;
  run(game, 2);
  const y0 = game.hero.y;
  let top = y0;
  let crossed = false;
  for (let i = 0; i < 60; i++) {
    game.step({ jump: true });
    top = Math.min(top, game.hero.y);
    crossed ||= inside(game);
    if (i > 2 && game.hero.onGround) break;
  }
  return { height: (y0 - top) / TILE, crossed, saut: game.hero.def.saut };
}

test('coin de plafond : une tête qui frôle un coin de 1 à 4 px monte quand même à sa hauteur ; à 5 px, elle cogne', () => {
  for (const graze of [1, 2, 3, 4]) {
    const { height, crossed, saut } = cornerJump(graze);
    assert.ok(Math.abs(height - saut) <= 0.3, `${graze} px : hauteur ${height.toFixed(2)} tuiles pour ${saut}`);
    assert.ok(!crossed, `${graze} px : jamais dans une tuile pleine`);
  }
  for (const graze of [5, 6, 8]) {
    const { height, crossed } = cornerJump(graze);
    assert.ok(height < 1.5, `${graze} px : le saut cogne (${height.toFixed(2)} tuiles)`);
    assert.ok(!crossed, `${graze} px : jamais dans une tuile pleine`);
  }
});

test('coin de plafond : dans un couloir d’une tuile de large, ni mur ni plafond traversé, aucune hauteur gagnée', () => {
  // Puits d'une tuile (colonne 10), murs pleins de chaque côté, plafond d'une tuile 3 rangées au-dessus du sol.
  const shaft = (open) => standing({
    draw: (put, ground) => {
      for (let row = ground - 8; row <= ground; row++) {
        put(row, 9, 'A');
        put(row, 11, 'A');
      }
      if (!open) put(ground - 3, 10, 'A');
    },
  });
  for (const open of [false, true]) {
    for (const offset of [0, 2, 6]) {
      const game = shaft(open);
      game.hero.x = 10 * TILE + offset;
      game.hero.vx = 0;
      run(game, 20);
      assert.ok(game.hero.onGround, 'posé au fond du puits');
      const y0 = game.hero.y;
      let top = y0;
      for (let i = 0; i < 60; i++) {
        game.step({ jump: true, right: i % 2 === 0, left: i % 2 === 1 });
        top = Math.min(top, game.hero.y);
        assert.ok(!inside(game), `pas ${i} : jamais dans une tuile pleine`);
        assert.ok(game.hero.x >= 10 * TILE && game.hero.x + game.hero.w <= 11 * TILE, `pas ${i} : reste dans le puits`);
      }
      const height = (y0 - top) / TILE;
      const ceiling = (15 - 1 - 3 + 1) * TILE; // bas de la tuile du plafond
      if (!open) assert.ok(top >= ceiling - 1e-6, `plafond fermé : la tête s'arrête dessous (y=${top.toFixed(1)})`);
      assert.ok(height <= game.hero.def.saut + 0.3, `hauteur ${height.toFixed(2)} tuiles, pas plus que la fiche`);
    }
  }
});

test('rebond contre un mur : il part encore à 2 px du mur, pas à 3 ; la glissade demande d’y être collé', () => {
  const wall = (put, ground) => {
    for (let row = ground - 7; row <= ground; row++) put(row, 10, 'A');
  };
  const near = (gap) => {
    const game = standing({ draw: wall });
    run(game, 40, { right: true }); // jusqu'au mur
    run(game, 10, (i) => ({ jump: i < 8 })); // en l'air, sans pousser
    assert.ok(!game.hero.onGround, 'le héros est en l’air');
    game.hero.x = 10 * TILE - game.hero.w - gap;
    game.hero.vx = 0;
    return game;
  };
  for (const gap of [0, 1, 2]) {
    const game = near(gap);
    game.step({ right: true, jump: true });
    assert.ok(game.hero.climbed && game.hero.vy < 0, `à ${gap} px du mur : rebond`);
  }
  const far = near(3);
  far.step({ right: true, jump: true });
  assert.ok(!far.hero.climbed, 'à 3 px du mur : pas de rebond');

  const slide = near(2);
  slide.step({ right: true });
  assert.equal(slide.hero.onWall, 0, 'à 2 px du mur : pas de glissade');
});
