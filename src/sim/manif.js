// La manif : les recrues qui la rejoignent, le cortège qu'on voit derrière le héros,
// et la nasse qui se referme sur elle.
//
// `game.crowd` est le nombre de manifestants : il n'est jamais plafonné. Le cortège dessiné en est
// l'image : un manifestant pour dix au début, quarante au plus.

import { TILE } from './world.js';
import { moveBox, overlap, hitsSolid } from './physics.js';
import { standDown, sturdy, KETTLE_FLOOR } from './enemy.js';
import { makeRng } from './rng.js';

const MAX_CORTEGE = 40;

/**
 * Les paliers de la manif (Valentin, « Paliers visibles ») : à 100, 300 et 1 000 manifestants, les tracts passent
 * un cran (`TIER_POWER`, le multiplicateur de `Game.power()` sous le premier palier, puis à chacun). Seul, le héros
 * reste à ×1. La poussée contre les lignes (`ligne.poussee`) n'en dépend pas. Les valeurs gardent le taux de victoire
 * du robot hésitant à 5 points près de l'ancienne force (`1 + log10(1 + manif) / 2`), niveau par niveau.
 */
export const MANIF_TIERS = Object.freeze([100, 300, 1000]);
export const TIER_POWER = Object.freeze([1.5, 2.2, 2.4, 2.8]);
/**
 * Franchir un palier pour la première fois repousse les automates qui marchent autour du héros : un recul, pas des
 * dégâts. `reach` et `height` : la zone, en pixels de part et d'autre du héros (une vue de téléphone fait 507 × 234) ;
 * `distance` : le recul, en pixels. Il s'arrête au bord de sa plateforme et contre un mur : personne n'est poussé dans
 * le vide. Seuls les automates à pied (`deplacement: marche`), au sol et réveillés, reculent : une unité fixe, un
 * véhicule, une moto, ce qui vole, une ligne qui tient et le boss restent où ils sont.
 */
export const TIER_PUSH = Object.freeze({ reach: 16 * TILE, height: 8 * TILE, distance: 32 });
/** `kick` s'amortit de 15 % par pas (`enemy.js`) : une vitesse de départ v parcourt v × DT / 0,15 pixels en tout. */
const KICK_PER_PIXEL = 0.15 * 60;

/** Le multiplicateur d'un palier (0 à 3). */
export const tierPower = (tier) => TIER_POWER[Math.max(0, Math.min(TIER_POWER.length - 1, tier))];

/** Le palier d'une manif de `crowd` personnes : combien de seuils de `MANIF_TIERS` elle atteint. */
export const tierOf = (crowd) => MANIF_TIERS.filter((n) => crowd >= n).length;

/**
 * Ce qui dit qu'une ligne de `content/pancartes/` est un slogan oral : son crédit commence par l'un de ces mots
 * (« scandé à Lyon… », « chanté place de la République… », « repris en boucle… », « lancé au mégaphone… », « slogan des
 * cortèges lycéens… »). Une pancarte, elle, est « vue ». La manif scande l'un de ces slogans en passant un palier.
 */
export const CHANT_CREDITS = Object.freeze(['scandé', 'chanté', 'repris', 'lancé', 'slogan']);

/** Le crédit d'une ligne la dit-il criée, chantée ou scandée ? (voir `CHANT_CREDITS`) */
export const isChant = (credit = '') => {
  const first = credit.normalize().trim().split(/\s/)[0].toLowerCase();
  return CHANT_CREDITS.includes(first);
};

/** Les slogans que la manif peut scander en passant un palier. */
export const chants = (bundle) => (bundle.pancartes || []).filter((p) => isChant(p.credit));

/**
 * Après chaque changement de la manif : le palier suit le nombre. Le premier passage d'un palier dans la partie est
 * un moment (un slogan scandé, tiré par `game.rng`, et les automates autour repoussés) ; repasser un palier déjà
 * atteint, ou redescendre, ne change que le palier.
 */
export function updateTier(game) {
  const tier = tierOf(game.crowd);
  if (tier === game.tier) return;
  const up = tier > game.tier;
  game.tier = tier;
  const { hero } = game;
  const x = hero.x + hero.w / 2;
  if (!up || tier <= game.tierBest) {
    game.emit('tier', { level: tier, up, first: false, x, y: hero.y });
    return;
  }
  game.tierBest = tier;
  const pool = chants(game.bundle);
  const chant = pool.length ? game.rng.pick(pool) : null;
  game.emit('tier', { level: tier, up, first: true, text: chant?.texte, credit: chant?.credit, x, y: hero.y });
  pushBack(game, x, hero.y + hero.h / 2);
}

/** Les automates à pied autour du héros reculent, chacun du côté où il est, sans quitter sa plateforme. */
function pushBack(game, x, y) {
  for (const e of game.enemies) {
    if (e.state === 'done' || e.state === 'sleep' || e.def.deplacement !== 'marche' || sturdy(e) || !e.onGround || e.rope) continue;
    const dx = e.x + e.w / 2 - x;
    if (Math.abs(dx) > TIER_PUSH.reach || Math.abs(e.y + e.h / 2 - y) > TIER_PUSH.height) continue;
    const dir = Math.sign(dx || 1);
    e.kick = dir * room(game.world, e, dir, TIER_PUSH.distance) * KICK_PER_PIXEL;
  }
}

/**
 * Jusqu'où une unité au sol peut reculer du côté `dir`, `most` pixels au plus : tant qu'elle a du sol sous toute sa
 * largeur et pas de mur devant elle.
 */
function room(world, e, dir, most) {
  const feet = e.y + e.h + 0.5;
  const ground = (x) => hitsSolid(world, x, feet, 1, 0.5);
  let d = 0;
  while (d < most) {
    const x = e.x + dir * (d + 1);
    if (!ground(x) || !ground(x + e.w - 1) || hitsSolid(world, x, e.y, e.w, e.h)) break;
    d++;
  }
  return d;
}

/** Les deux drapeaux qui ouvrent toujours la manif, dans cet ordre. */
const LEADING_FLAGS = ['tricolore', 'lfi'];

/**
 * L'ordre des drapeaux du cortège : le tricolore, puis LFI, puis les autres tirés selon la graine de la partie
 * (un hasard à part, qui ne tire pas dans game.rng). `weightOf(id)` donne la proximité d'une lutte (1 à 3) ;
 * son poids est la proximité au carré (1, 4, 9) : une lutte proche sort environ neuf fois plus tôt qu'une lointaine.
 * Tirage pondéré sans remise (Efraimidis–Spirakis) : chaque drapeau reçoit la clé u^(1/poids), on range par clé
 * décroissante. D'une partie à l'autre, chacun finit par défiler.
 */
export function flagOrder(ids, seed, weightOf = () => 1) {
  const lead = LEADING_FLAGS.filter((id) => ids.includes(id));
  const rng = makeRng(seed);
  const rest = ids
    .filter((id) => !lead.includes(id))
    .map((id) => ({ id, key: Math.pow(rng.next(), 1 / Math.max(1, weightOf(id) || 1) ** 2) }))
    .sort((a, b) => b.key - a.key)
    .map((d) => d.id);
  return [...lead, ...rest];
}

/** Les drapeaux du contenu dans l'ordre de cette partie, pondérés par leur proximité : le cortège et le carton du camarade libéré. */
export const gameFlags = (bundle, seed) => flagOrder(Object.keys(bundle.drapeaux || {}), seed, (id) => bundle.drapeaux[id].proximite);
const SPACING = 7; // points de trace entre deux manifestants
const KINDS = ['pancarte', 'drapeau', 'fanfare'];
const MAX_FLAGS = 8; // porteurs de drapeau au plus : le tricolore, LFI et six luttes ; au-delà, leur place prend une pancarte
const INSTRUMENTS = ['tambour', 'trompette', 'soubassophone'];
const GRAVITY = 900;
const PUSH_REACH = 64; // un manifestant repoussé par le canon à eau ne s'éloigne pas plus de sa place

const NASSE_DISTANCE = 140; // les lignes apparaissent à cette distance du repère, de chaque côté…
const NASSE_GAP = 40; // …et s'arrêtent à celle-ci : on n'écrase personne
const NASSE_TIME = 20; // secondes avant que la nasse soit levée, quoi qu'il arrive

// ---------------------------------------------------------------- recrues

export function createRecruit(def, cx, feetY) {
  return {
    id: def.id, def, x: cx - def.largeur / 2, y: feetY - def.hauteur, w: def.largeur, h: def.hauteur,
    vx: 0, vy: 0, joined: false, animTime: 0, hitX: 0, hitY: 0,
  };
}

/** Une recrue attend sur place ; elle rejoint la manif dès que le héros la touche. */
export function updateRecruits(game, dt) {
  const { hero, world } = game;
  for (const r of game.recruits) {
    if (r.joined) continue;
    r.animTime += dt;
    if (r.y < world.h * TILE) {
      r.vy = Math.min(r.vy + GRAVITY * dt, 500); // si on creuse sous ses pieds, elle descend
      moveBox(world, r, dt);
      if (r.hitY) r.vy = 0;
    }
    if (!hero.dead && overlap(hero, r)) joinRecruit(game, r);
  }
}

/** Une seule fois par recrue : la manif grossit (apport) ou se multiplie (assemblée générale). */
export function joinRecruit(game, r) {
  if (r.joined) return;
  r.joined = true;
  const { def } = r;
  const n = def.multiplie > 0 ? Math.max(1, Math.round(game.crowd * def.multiplie) - game.crowd) : def.apport;
  const x = r.x + r.w / 2;
  game.stats.recruits++;
  const before = game.stats.signs;
  game.addCrowd(n);
  // Une street medic soigne : elle rend des coups au personnage en jeu, sans dépasser son maximum.
  const { hero } = game;
  const healed = def.soin > 0 && !hero.dead ? Math.min(def.soin, hero.def.pv - hero.hp) : 0;
  hero.hp += healed;
  game.emit('recruit', { id: def.id, n, crowd: game.crowd, x, y: r.y, healed });
  // Arrivée avec une pancarte : elle crie ce qui y est écrit, mot pour mot, et rien d'autre. Sinon, son slogan.
  const sign = game.stats.signs > before ? game.signs.at(-1) : null;
  if (sign) game.emit('bubble', { x, y: r.y - 6, text: sign });
  else if (def.slogan.length) game.emit('bubble', { x, y: r.y - 6, text: def.slogan[(game.stats.recruits - 1) % def.slogan.length] });
  game.sfx('recrue', x);
  game.discover('recrue', def.id);
  game.addPanic(2);
}

// ---------------------------------------------------------------- cortège

/** Combien de manifestants on dessine pour une foule donnée : jamais plus qu'il n'y en a, quarante au plus. */
const ODDS = [6, 4, 3, 2]; // une légendaire sort trois fois moins qu'une commune : sur 344 pancartes, une légendaire tous les 70 tirages environ
const SIGN_CHANCE = 0.5; // un groupe qui arrive porte une pancarte une fois sur deux

/** Tire une ligne au sort, les plus rares moins souvent (`odds` : le poids de chaque rareté). */
export function drawSign(game, pool, odds = ODDS) {
  let roll = game.rng.next() * pool.reduce((sum, p) => sum + (odds[p.rarete] ?? 1), 0);
  return pool.find((p) => (roll -= odds[p.rarete] ?? 1) < 0) ?? pool.at(-1) ?? null;
}

/**
 * Des gens rejoignent la manif : parfois, l'un d'eux porte une pancarte. C'est la seule façon d'en voir arriver une.
 * Une tranche de vingt personnes en apporte une, une fois sur deux (au moins une tranche, quatre au plus) ; elle est
 * tirée parmi toutes celles du jeu : nouvelle ou déjà vue, c'est le hasard.
 */
export function bringSigns(game, n) {
  const groups = Math.max(1, Math.min(4, Math.round(n / 20)));
  for (let i = 0; i < groups; i++) {
    if (game.rng.next() >= SIGN_CHANCE) continue;
    const sign = drawSign(game, game.bundle.pancartes || []);
    if (!sign) return;
    game.stats.signs++;
    game.signs.push(sign.texte);
    game.emit('sign', { text: sign.texte, rarity: sign.rarete });
    // Dans le cortège qu'on voit : un porteur aux mains vides la prend, sinon elle remplace la plus ancienne.
    const carriers = game.cortege.filter((m) => m.kind === 'pancarte');
    const free = carriers.find((m) => !m.label);
    if (free) free.label = sign.texte;
    else if (carriers.length) carriers[game.stats.signs % carriers.length].label = sign.texte;
  }
}

export const visibleCortege = (crowd) => Math.max(0, Math.min(crowd, MAX_CORTEGE, 2 + Math.ceil(crowd / 10)));

/** Ajuste le cortège dessiné au nombre de manifestants (seulement si le niveau a un cortège). */
export function syncCortege(game) {
  if (!game.level.cortege) return;
  const { hero, bundle, cortege } = game;
  const wanted = visibleCortege(game.crowd);
  if (cortege.length > wanted) cortege.length = wanted;
  const flags = cortege.length < wanted ? gameFlags(bundle, game.seed) : [];
  while (cortege.length < wanted) {
    const n = cortege.length;
    const turn = Math.floor(n / KINDS.length);
    let kind = KINDS[n % KINDS.length];
    if (kind === 'drapeau' && turn >= MAX_FLAGS) kind = 'pancarte';
    let label = INSTRUMENTS[turn % INSTRUMENTS.length];
    // Un nouveau porteur prend une pancarte déjà arrivée dans la manif, s'il en reste une que personne ne montre.
    if (kind === 'pancarte') label = game.signs.findLast((t) => !cortege.some((m) => m.label === t)) ?? '';
    if (kind === 'drapeau') label = flags.length ? flags[turn % flags.length] : '';
    cortege.push({
      x: hero.x + hero.w / 2, y: hero.y + hero.h, facing: hero.facing, kind, label, gassed: 0, pushed: 0, shove: 0,
      animTime: n * 0.13, counted: false,
    });
  }
}

/**
 * Le cortège rejoue la trace du héros : chaque manifestant vise un point plus ancien.
 * Position d'un manifestant : `x` = centre, `y` = pieds.
 */
export function updateCortege(game, dt) {
  const { trail } = game;
  if (!trail.length) return;
  const clouds = [];
  const harmful = game.harmfulClouds();
  game.cortege.forEach((m, i) => {
    let k = Math.max(0, trail.length - 1 - (i + 1) * SPACING);
    while (k < trail.length - 1 && !trail[k].ground) k++; // jamais figé en l'air
    const target = trail[k];
    const dx = target.x - m.x;
    const dy = target.y - m.y;
    m.pushed = Math.max(0, m.pushed - dt);
    if (m.pushed > 0) {
      // Repoussé par le canon à eau : il recule, et ne reprend sa marche qu'une fois le jet passé.
      const x = m.x + m.shove * dt;
      if (Math.abs(target.x - x) <= PUSH_REACH) m.x = x;
    } else if (Math.abs(dx) > 96 || Math.abs(dy) > 96) {
      m.x = target.x;
      m.y = target.y;
    } else {
      m.x += Math.max(-4, Math.min(4, dx));
      m.y += Math.max(-5, Math.min(5, dy));
    }
    if (Math.abs(dx) > 0.5) {
      m.facing = Math.sign(dx);
      m.animTime += dt;
    }
    m.gassed = Math.max(0, m.gassed - dt);
    const cloud = m.gassed <= 0 && harmful.find((c) => Math.hypot(c.x - m.x, c.y - (m.y - 8)) < c.r);
    if (!cloud) return;
    m.gassed = 3;
    if (!m.counted) {
      m.counted = true;
      game.stats.gassed++; // chaque manifestant gazé compte une fois
    }
    if (!cloud.dispersed) {
      cloud.dispersed = true; // un nuage disperse une fois, pas à chaque manifestant qu'il touche
      clouds.push(cloud);
    }
  });
  for (const cloud of clouds) game.disperse(0.03, 'gaz', { x: cloud.x, y: cloud.y - cloud.r });
}

// ---------------------------------------------------------------- nasse

/** Pieds posés au sol dans la colonne de `cx`, en cherchant à partir d'un peu au-dessus de `nearY`. */
export function standingAt(world, cx, nearY) {
  const tx = Math.floor(cx / TILE);
  let ty = Math.max(0, Math.floor(nearY / TILE) - 4);
  while (ty < world.h && (world.solid(tx, ty) || !world.solid(tx, ty + 1))) ty++;
  return ty < world.h ? (ty + 1) * TILE : null;
}

/**
 * Les pieds sont-ils à l'étage dont `ground` est le sol : posés dessus, ou en l'air moins d'un étage (KETTLE_FLOOR)
 * au-dessus ? C'est là que le repère « N » se déclenche.
 */
export const onFloor = (feet, ground) => feet > ground - KETTLE_FLOOR && feet <= ground + TILE / 2;

/**
 * Le héros est-il sorti de l'étage de la nasse, dont `ground` est le sol ? Posé un étage au-dessus, ou descendu d'un
 * étage entier (métro, galerie). Un saut n'en sort pas, un trou d'une case non plus (creusé, ou laissé par une grenade).
 */
export const offFloor = (hero, ground) => {
  const feet = hero.y + hero.h;
  return feet >= ground + KETTLE_FLOOR || (hero.onGround && feet <= ground - KETTLE_FLOOR);
};

/**
 * La nasse : quand le héros passe un repère « N », à son étage, des lignes apparaissent des deux côtés et se referment.
 * Avec `nasse.rythme` dans l'en-tête du niveau, elle revient aussi d'elle-même, toutes les tant de secondes,
 * là où le héros se trouve (au sol, hors combat de boss).
 * Elle ne tient que l'étage de ses lignes. Jamais une impasse : elle prend fin si le héros en sort (sur le côté,
 * à l'étage au-dessus, ou un étage plus bas : métro, galerie), si une ligne cède, ou au bout de NASSE_TIME.
 * `game.kettle` = null | { x, y, t, limit, x0, x1 } (y : le sol de ses lignes ; x0 et x1 : leurs bords intérieurs).
 */
export function updateKettle(game, dt) {
  const { hero } = game;
  const cx = hero.x + hero.w / 2;
  const k = game.kettle;
  if (!k) {
    if (hero.dead || game.truce) return; // le boss vaincu, plus de nasse
    const feet = hero.y + hero.h;
    const mark = game.nasses.find((n) => !n.on && Math.abs(n.x - cx) <= TILE / 2 && onFloor(feet, n.y));
    const pace = game.level.nasse?.rythme || 0;
    game.kettleClock += dt;
    if (mark) startKettle(game, mark);
    else if (pace > 0 && game.kettleClock >= pace && hero.onGround && !game.boss?.active) startKettle(game, { x: cx, y: feet });
    if (game.kettle || (pace > 0 && game.kettleClock >= pace && hero.onGround && !game.boss?.active)) game.kettleClock = 0; // un essai par période
    return;
  }
  k.t += dt;
  const standing = (side) => k.units.filter((e) => e.kettle === side && e.state !== 'done');
  const left = standing(-1);
  const right = standing(1);
  k.x0 = left.length ? Math.max(...left.map((e) => e.x + e.w)) : k.x - NASSE_DISTANCE;
  k.x1 = right.length ? Math.min(...right.map((e) => e.x)) : k.x + NASSE_DISTANCE;
  const outerLeft = left.length ? Math.min(...left.map((e) => e.x)) : k.x0;
  const outerRight = right.length ? Math.max(...right.map((e) => e.x + e.w)) : k.x1;

  let reason = null;
  if (k.t >= k.limit) reason = 'time';
  else if ((k.closed.left && !left.length) || (k.closed.right && !right.length)) reason = 'broken';
  else if (!hero.dead && (cx < outerLeft || cx > outerRight || offFloor(hero, k.y))) reason = 'out';
  if (!reason) return;
  for (const e of k.units) {
    if (e.state === 'done') continue;
    standDown(e); // la nasse est levée : les lignes se rangent…
    e.dismissed = true; // …et quittent les lieux quand la suivante se forme
  }
  game.kettle = null;
  game.emit('kettle', { state: 'end', reason });
}

function startKettle(game, mark) {
  mark.on = true;
  const { level, bundle, world } = game;
  const def = bundle.ennemis?.[level.nasse?.ennemi];
  if (!def) return;
  game.enemies = game.enemies.filter((e) => !e.dismissed); // les lignes de la nasse précédente sont reparties
  const units = [];
  for (const side of [-1, 1]) {
    for (let rank = 0; rank < level.nasse.nombre; rank++) {
      const x = mark.x + side * (NASSE_DISTANCE + rank * (def.largeur + 2));
      if (x < TILE || x > world.w * TILE - TILE) continue;
      const feet = standingAt(world, x, mark.y);
      if (feet === null) continue; // pas de sol à cet endroit : personne
      units.push(game.spawnEnemy(def.id, x, feet, { state: 'alert', kettle: side, rank, facing: -side }));
    }
  }
  if (!units.length) return;
  game.kettle = {
    x: mark.x, y: mark.y, t: 0, limit: NASSE_TIME, gap: NASSE_GAP, speed: level.nasse.vitesse, units,
    x0: mark.x - NASSE_DISTANCE, x1: mark.x + NASSE_DISTANCE,
    closed: { left: units.some((e) => e.kettle < 0), right: units.some((e) => e.kettle > 0) },
  };
  game.emit('kettle', { state: 'start', x: mark.x });
  game.sfx('nasse', mark.x);
}
