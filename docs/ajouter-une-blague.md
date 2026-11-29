# Ajouter une pancarte ou un bandeau

Une ligne de texte, et c'est dans le jeu.

```text
LE TEXTE DE LA PANCARTE | vue à Paris, 22 nov. 2026
```

Vous l'avez vue ou entendue vous-même ? Le lieu et le jour suffisent.

**[Écrire la mienne sur GitHub](https://github.com/ultragaucheforce/ultragaucheforce.github.io/new/main/content/pancartes?filename=ton-pseudo.txt&value=%23%20Vues%20par%20%3A%20ton%20pseudo%0ALE%20TEXTE%20DE%20LA%20PANCARTE%2C%20MOT%20POUR%20MOT%20%7C%20vue%20%C3%A0%20Paris%2C%2022%20nov.%202026%0A)** : le fichier s'ouvre prérempli. Remplacez `ton-pseudo` dans le nom, écrivez une pancarte par ligne, puis **Commit changes… → Propose changes**. Le bouton « Proposer une pancarte », au bout du rayon Pancartes de la Collection, ouvre la même page.

## Une pancarte, un slogan

<!-- fichier: content/pancartes/camille.txt -->
```text
# Vues par : Camille
LE TEXTE EXACT DE LA PANCARTE | vue à Lyon, 22 nov. 2026
LE SLOGAN TEL QU'IL EST SCANDÉ | scandé à Paris, sept. 2025
LA PANCARTE D'UN ARTICLE | vue à Nantes, mars 2023 — https://adresse-de-l-article
```

- En majuscules, mot pour mot.
- « vue à … » pour une pancarte, « scandé à … » pour un slogan : la ville et la date.
- Un crédit qui commence par « scandé », « chanté », « repris », « lancé » ou « slogan » dit un slogan crié : la manif le scande aussi, en grand, quand elle passe 100, 300 ou 1 000 manifestants (la liste : `CHANT_CREDITS`, `src/sim/manif.js`).
- Lue dans un article, vue sur une image qui circule : ajoutez son adresse après « — ».

Le cortège les brandit. Les banderoles et les tags du décor reprennent celles de 24 caractères au plus. Une recrue peut la reprendre : clé `slogan` de [sa fiche](ajouter-un-personnage.md#une-recrue).

## Un bandeau

Un bandeau de chaîne d'info va dans [`content/manchettes/`](https://github.com/ultragaucheforce/ultragaucheforce.github.io/new/main/content/manchettes?filename=ton-pseudo.txt). PANIQUE TV le diffuse en alerte quand la panique monte.

<!-- fichier: content/manchettes/camille.txt -->
```text
# Bandeaux relevés par Camille
Le texte exact du bandeau ? | Nom de la chaîne, 24 sept. 2023 — https://adresse-de-la-source
```

- Le texte tel qu'il était à l'écran, ponctuation comprise. Le jeu l'affiche en majuscules.
- La chaîne et le jour.
- Le lien est obligatoire : un article ou un observatoire des médias qui cite le bandeau. Ceux du jeu viennent des relevés d'[Acrimed](https://www.acrimed.org).

Entre deux alertes, PANIQUE TV fait défiler de vraies déclarations : celles de [`content/citations/`](ajouter-une-source.md).

## Dans le jeu

Chacune se débloque en jouant et se retrouve dans la Collection, rayons « Pancartes » et « Vu à la télé ». Une pancarte se débloque quand elle arrive dans la manif : une tranche de vingt personnes qui rejoint le cortège en apporte une, une fois sur deux, tirée au hasard parmi toutes.

Votre fichier à vous, pas celui d'un autre : zéro conflit.

## La rareté

Chaque ligne a une rareté : commune, rare, épique ou légendaire. Les plus rares sortent moins souvent. Elle se juge sur trois critères :

- **Créativité** : une image, une forme, un détournement.
- **Originalité** : pas le slogan de toutes les manifs.
- **Comique** : un jeu de mots, de l'ironie, une chute.

Légendaire : les trois au plus haut. Épique : deux nets. Rare : une vraie trouvaille. Commune : un slogan rituel, un constat. Pour un bandeau, on juge la trouvaille de la chaîne.

Sans `rareté:`, la ligne est commune. Vous pouvez en proposer une au bout de la ligne : `commune`, `rare`, `épique` ou `légendaire`.

```text
TU NOUS METS 64 ANS, ON TE MAI 68 | vue à Paris, mars 2023 — https://www.carenews.com/news/reforme-des-retraites-a-la-manifestation-du-7-mars-les-jeunes-interrogent-la-place-du-travail | rareté: légendaire
```

La relecture la garde ou la change.

## Corriger une ligne

Une faute dans un texte déjà dans le jeu : corrigez-la, et gardez l'ancien texte au bout de la ligne.

```text
LE TEXTE CORRIGÉ | vue à Lyon, janv. 2023 | était: LE TEXTE D'AVANT
```

Les joueurs qui l'avaient débloquée la gardent. Laissez `rareté:` où il est, s'il y en a un. S'il y a déjà un `était:` au bout de la ligne, n'y touchez pas : c'est le tout premier texte qui compte.
