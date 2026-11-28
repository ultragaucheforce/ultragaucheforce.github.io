// Le poids des coups, côté client : l'arrêt sur image, le son placé à gauche ou à droite, la tuile qui cède.
// Rien ici ne touche à la simulation : on lit ses événements, on décide de ce que l'écran et les oreilles en font.

/** L'arrêt sur image, en secondes, selon ce qui vient d'arriver. */
export const HOLD = { down: 0.05, overrun: 0.08, tier: 0.12, boss: 0.15 };

/** L'arrêt que demande un événement de la simulation (0 s'il n'en demande pas). */
function holdOf(e) {
  if (e.type === 'down') return HOLD.down;
  if (e.type === 'overrun') return HOLD.overrun;
  if (e.type === 'tier' && e.first) return HOLD.tier; // la manif passe un palier pour la première fois
  if (e.type === 'boss' && e.state === 'defeated') return HOLD.boss;
  return 0;
}

/**
 * Ce qu'il reste d'arrêt sur image après ces événements. Les arrêts ne s'additionnent pas : on garde le plus long
 * en cours, pour qu'une rafale de pannes ne fige pas le jeu. En « Effets réduits », aucun arrêt.
 * @param {Array<{type: string}>} events  les événements d'un pas
 * @param {number} left  l'arrêt en cours, en secondes
 * @param {boolean} reduced  « Effets réduits »
 */
export function holdAfter(events, left, reduced) {
  if (reduced) return 0;
  let hold = left;
  for (const e of events) hold = Math.max(hold, holdOf(e));
  return hold;
}

/**
 * Une tuile qui casse pour de bon : les six éclats de `Game.tileDestroyed`. Une tuile abîmée en lance deux,
 * un automate en panne cinq, un mot abattu dix (`src/sim/`).
 */
export const isTileBreak = (e) => e.type === 'debris' && e.n === 6;

/**
 * Où s'entend un son : à gauche (−1) ou à droite (1) selon sa place par rapport au centre de la caméra,
 * et deux fois moins fort hors de l'écran.
 * @param {number} x  la position de l'événement, en pixels du monde
 * @param {number} left  le bord gauche de la caméra
 * @param {number} width  la largeur de la vue
 */
export function stereo(x, left, width) {
  const half = width / 2;
  const off = (x - (left + half)) / half;
  return { pan: Math.max(-1, Math.min(1, off)), volume: Math.abs(off) > 1 ? 0.5 : 1 };
}
