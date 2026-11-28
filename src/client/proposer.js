// Proposer depuis le jeu : une adresse GitHub qui crée un fichier prérempli dans `content/`.
// Rien d'autre : ni compte, ni API. GitHub fait le reste (copie du dépôt, proposition).

/** Quatre caractères au hasard : deux contributeurs ne proposent pas le même nom de fichier. */
export const token = () => Math.random().toString(36).slice(2, 6).padEnd(4, '0');

/** La forme la plus simple d'une pancarte vue en manif : le texte, le lieu, la date. */
export const PANCARTE_TEMPLATE = [
  '# Vues par : ton pseudo',
  'LE TEXTE DE LA PANCARTE, MOT POUR MOT | vue à Paris, 22 nov. 2026',
].join('\n') + '\n';

/**
 * L'adresse qui crée un fichier de pancartes, à un nom que personne d'autre n'aura.
 * @param {string} repo  l'adresse du dépôt
 * @param {{day?: Date, tag?: string}} o  le jour et le suffixe (fixés dans les tests)
 */
export function pancarteProposal(repo, { day = new Date(), tag = token() } = {}) {
  const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const filename = `vues-${date}-${tag}.txt`;
  return `${repo}/new/main/content/pancartes?filename=${encodeURIComponent(filename)}&value=${encodeURIComponent(PANCARTE_TEMPLATE)}`;
}
