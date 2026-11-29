// Combien de parties le robot « mortel » gagne-t-il ? Un repère de difficulté, à refaire à l'identique :
//   npm run robot            quarante parties par niveau
//   npm run robot -- 100     cent parties par niveau
// Graines 7919, 15838, 23757… ; héros de départ : celui de la fiche du niveau ; un seul personnage au départ ;
// six minutes quarante de jeu au plus par partie. Le robot fonce et n'esquive rien : un humain fait mieux.
//
// Le robot hésite : une fois toutes les 1,5 s en moyenne, il lâche les flèches 5 à 30 pas, sans cesser de tirer.
// Ce hasard a sa propre graine (n × 104729 + 1) et ne touche pas à celui de la partie. Sans lui, le robot ne tire
// rien au hasard et vingt graines peuvent rejouer la même partie : « parties distinctes » dit combien il en a joué.

import { loadContent } from './content.mjs';
import { Game } from '../src/sim/game.js';
import { botActions } from '../src/sim/bot.js';
import { makeRng } from '../src/sim/rng.js';

const { bundle, errors } = loadContent();
if (errors.length) {
  console.error('Le contenu a des erreurs : lance d’abord « npm run verifier ».');
  process.exit(1);
}
const games = Math.max(1, Number(process.argv[2]) || 40);
const LIMIT = 60 * 400;

for (const id of Object.keys(bundle.niveaux)) {
  const tally = { won: 0, lost: 0, playing: 0 };
  let deaths = 0;
  const distinct = new Set();
  for (let n = 1; n <= games; n++) {
    const game = new Game(bundle, id, { seed: n * 7919 });
    const memory = {};
    const noise = makeRng(n * 104729 + 1);
    let pause = 0;
    let step = 0;
    for (; step < LIMIT && game.status === 'playing'; step++) {
      let act = botActions(game, memory);
      if (pause > 0) {
        pause--;
        act = { ...act, left: false, right: false };
      } else if (noise.next() < 1 / 90) pause = 5 + Math.floor(noise.next() * 26);
      game.step(act);
      game.events.length = 0;
    }
    tally[game.status]++;
    deaths += game.stats.deaths;
    // Deux parties sont les mêmes si elles finissent au même pas, au même endroit, avec le même bilan.
    const { stats, hero } = game;
    distinct.add([game.status, step, hero.def.id, hero.x.toFixed(1), stats.deaths, stats.rescues, stats.recruits, game.crowd].join('|'));
  }
  console.log(`${bundle.niveaux[id].titre} : ${tally.won} victoires sur ${games}, ${tally.lost} défaites, ${tally.playing} parties non finies ; ${(deaths / games).toFixed(1)} personnages perdus par partie ; parties distinctes : ${distinct.size}`);
}
