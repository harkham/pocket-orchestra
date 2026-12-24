# Contribuer

[Read in English](CONTRIBUTING.md)

```sh
npm install   # active aussi la vérification des messages de commit
npm run dev
```

Avant d’ouvrir une PR : `npm run build && npm run check && npm test && npm run test:e2e`. La dernière commande pilote le Chrome installé sur votre ordinateur.

## Deux langues

Chaque texte de la page existe en anglais et en français, dans `src/i18n`. Si vous en ajoutez un à `en.ts`, `npm run check` échoue tant qu’il manque à `fr.ts`. Le README et ce guide existent aussi dans les deux langues : modifiez les deux.

Le code, les commentaires, les commits et le `CHANGELOG.md` sont en anglais seulement.

## Messages de commit

Le numéro de version et le `CHANGELOG.md` sont tirés des messages de commit, **écrits en anglais** au format [Conventional Commits](https://www.conventionalcommits.org/fr/v1.0.0/).

| Message                                                      | Effet sur la version                              |
| ------------------------------------------------------------ | ------------------------------------------------- |
| `fix: start the sound on iPhone`                             | 1.4.2 → 1.4.3 (de même pour `perf:` et `revert:`) |
| `feat(stage): add the clarinet`                              | 1.4.2 → 1.5.0                                     |
| `feat!: change the room format`                              | 1.4.2 → 2.0.0                                     |
| `docs:` `test:` `refactor:` `style:` `build:` `ci:` `chore:` | aucun                                             |

Une rupture peut aussi s’expliquer à la fin du message :

```
feat: change the room format

BREAKING CHANGE: pages opened before the update must be reloaded.
```

**Pas d’espace avant les deux-points**, contrairement à l’usage français : release-please ignorerait le commit sans prévenir. Un hook refuse ces messages au moment du commit, et la CI vérifie le titre et les commits de chaque PR.

Tant que la version est inférieure à 1.0.0, une rupture ne fait monter que le numéro du milieu (0.1.0 → 0.2.0).

## Comment sort une version

Personne ne modifie un numéro de version ni ne crée un tag à la main : [release-please](https://github.com/googleapis/release-please) s’en charge.

1. Les changements arrivent sur `main`, de préférence par une PR et « Squash and merge ». Les tests se lancent.
2. S’ils passent, une PR nommée `chore(main): release X.Y.Z` s’ouvre, ou se met à jour. Elle contient le nouveau numéro et la nouvelle section du `CHANGELOG.md`.
3. Elle peut attendre. Chaque changement qui arrive sur `main` s’y ajoute.
4. La fusionner, c’est décider de publier. Les tests se relancent, puis le tag `vX.Y.Z` et la release GitHub sont créés, et la [copie solo](https://harkham.github.io/tutti/fr/) sur GitHub Pages est mise à jour.
5. Pour la mettre sur [tutti.fabienjegu.fr](https://tutti.fabienjegu.fr/fr/), lancez `deploy/deploy.sh` sur `main`, à un moment où personne ne joue.

`package.json` est le seul endroit où le numéro est écrit. Le build le lit, et la page l’affiche en bas des Coulisses avec l’empreinte courte du commit.

Sur la PR de version, les vérifications attendent un clic sur « Approve workflows to run », parce que c’est un workflow qui l’a ouverte. Elles sont facultatives : les mêmes se lancent sur `main` après la fusion, avant toute publication.

Le `CHANGELOG.md` et `.release-please-manifest.json` sont écrits par release-please, à sa façon. Ils sont exclus de Biome dans `biome.json` : sans cela, la CI échouerait après chaque version.

Pour choisir un numéro vous-même, 1.0.0 par exemple :

```sh
git commit --allow-empty -m "chore: declare the project stable" -m "Release-As: 1.0.0"
```

### Les réglages sur GitHub, une seule fois

- **Settings > Actions > General > Workflow permissions** : cochez « Allow GitHub Actions to create and approve pull requests ». Sans cela, l’étape 2 échoue.
- Pour mettre chaque version en ligne avec GitHub Pages :
  - **Settings > Pages > Source** : choisissez « GitHub Actions » ;
  - **Settings > Secrets and variables > Actions > Variables** : ajoutez `DEPLOY_PAGES` avec la valeur `true`. Sans elle, rien n’est déployé.
  - Pour mettre `main` en ligne entre deux versions, lancez le workflow « Release » à la main depuis l’onglet Actions.

## Refaire le film et les images du README

```sh
npm run film                 # docs/<langue>/film.webp, et film.mp4 avec le son
npm run film -- --only fr    # une seule langue
npm run film -- --draft      # un essai rapide, dans le dossier temporaire
npm run film -- --posters    # les images fixes, dont celles des liens partagés
```

Le film demande [ffmpeg](https://ffmpeg.org), dans le `PATH` ou indiqué par la variable `FFMPEG`. Ce n’est pas une capture d’écran : la vraie application tourne avec une horloge, un réseau et une carte son virtuels, avancés [image par image](scripts/film/time.js). Le résultat est fluide quelle que soit la machine. Refaites-le quand l’interface change. Son QR code mène à l’adresse `homepage` de `package.json` : qui le scanne obtient sa propre scène.

Un README ne lit que les films hébergés par GitHub. Pour remplacer celui qui a le son, déposez chaque `film.mp4` dans la description d’une PR, enregistrez, puis mettez l’adresse donnée par GitHub dans le README de la même langue.
