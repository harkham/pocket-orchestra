# Tutti

_Tutti_, « tous ensemble » en italien : c’est ce qu’indique une partition quand tout l’orchestre entre. Celui-ci tient dans vos poches.

[Read in English](README.md)

<p><img src="docs/fr/film.webp" width="960" alt="Neuf instruments dessinés en arcs autour d’un QR code. Un téléphone scanne le code et prend la harpe, deux autres prennent les violons et le marimba, puis quarante téléphones remplissent la scène."></p>

**[Lancez l’orchestre sur un ordinateur : tutti.fabienjegu.fr](https://tutti.fabienjegu.fr/fr/)**, avec le son, et faites scanner le code aux téléphones qui vous entourent.

<details>
<summary>Ou regardez ce film avec le son (26 secondes, GitHub le lance en muet)</summary>

https://github.com/user-attachments/assets/73479c47-c35b-4caf-88e2-fc884b84e05f

</details>

Neuf musiciens jouent sur un écran. Quand quelqu’un scanne le QR code, il prend la place de l’un d’eux : l’instrument quitte l’écran et sort de son téléphone, en mesure avec tous les autres.

**Vous êtes seul ?** La page marche tout aussi bien. Cliquez sur un instrument et vous le jouez à la souris, au doigt ou au clavier, pendant que les huit autres continuent.

**Vous êtes loin l’un de l’autre ?** Envoyez le lien, ou dictez le code de quatre lettres : il se tape sous « J’ai un code ». À l’entrée, votre invité indique qu’il est ailleurs. Son ordinateur ou son téléphone joue alors tout l’orchestre, et chacun entend ce que joue l’autre.

## Le lancer chez vous

Il faut [Node](https://nodejs.org) 22.19 ou plus récent.

```sh
git clone https://github.com/harkham/tutti.git
cd tutti
npm install
npm run dev
```

Ouvrez <http://localhost:5173> et lancez l’orchestre. Le QR code pointe vers votre ordinateur sur le réseau local : tout téléphone connecté au même Wi-Fi peut le scanner, sans rien installer.

La page parle français et anglais. Chaque appareil l’affiche dans sa langue, et un bouton permet d’en changer sans interrompre la musique.

## Neuf instruments, neuf gestes

<p><img src="docs/fr/instruments.png" width="830" alt="Glockenspiel : touchez les lames. Marimba : frappez, restez appuyé pour rouler. Cor : restez appuyé, le son enfle. Timbales : frappez une peau. Harpe : balayez les cordes. Flûte : restez appuyé et glissez. Contrebasse : pincez une corde. Violons et violoncelles : frottez comme avec un archet."></p>

Il n’y a pas de fausse note possible. Le doigt choisit une hauteur, et cette hauteur est toujours prise dans l’accord du moment. Les percussions s’aimantent à la double croche. Quand vous lâchez l’instrument, il reprend sa partition au bout de deux mesures.

Au programme : le _Canon en ré_ de Pachelbel, _Dans l’antre du roi de la montagne_ de Grieg et la _Première Gymnopédie_ de Satie, [arrangés](shared/music/pieces.ts) pour ces neuf instruments. Le morceau, le tempo et la nuance se dirigent depuis l’écran.

## Comment quarante téléphones jouent ensemble

Le réseau ne transporte jamais de son, seulement des dates.

<p><img src="docs/fr/cue.png" width="830" alt="La salle annonce un nouveau tempo dans 450 millisecondes. Le message met 14, 62 puis 155 millisecondes pour atteindre trois téléphones, qui attendent chacun la même heure pour changer ensemble."></p>

1. **Une heure commune.** Chaque téléphone échange des messages datés avec la salle, et en déduit le décalage et la dérive de sa propre [horloge](src/net/clock.ts). Les allers-retours rapides pèsent plus que les lents, comme dans NTP.
2. **Toute la partition dans chaque poche.** Pour savoir où en est la musique, il suffit de connaître [un repère](shared/transport.ts) : « à telle heure on était au temps 64, à 88 à la minute ».
3. **Des notes programmées, pas déclenchées.** Chaque note est [posée à l’avance](src/audio/performer.ts) sur l’horloge de la carte son. Une page qui ralentit ne fait pas trébucher la musique.
4. **Des ordres datés.** Une pause ou un changement de tempo prend effet 450 ms plus tard, un changement de morceau à la mesure suivante, et toujours au même instant pour tout le monde.
5. **Un accordage au micro.** Aucune horloge ne voit le retard entre la carte son et l’air, qui dépasse souvent 100 ms sur une enceinte Bluetooth. « Accorder » fait [siffler](src/audio/chirp.ts) chaque téléphone à son tour. Le micro de l’ordinateur mesure les écarts, et chacun reçoit sa correction.

Quand vous jouez vous-même, le son part de votre téléphone sans attendre le réseau. Quand votre téléphone se verrouille, l’écran reprend sa partie, puis la lui rend à son réveil.

### Quand quelqu’un joue de loin

Dans une salle, c’est l’air qui mélange les instruments : chaque appareil ne joue que le sien. Quelqu’un qui est loin n’en entend rien, alors [son appareil](src/audio/ensemble.ts) joue les neuf parties de la partition.

Quand un musicien prend la main, ce sont ses gestes qui voyagent, pas le son : position, force, instant et numéro du doigt. De l’[autre côté](src/audio/echo.ts), chaque geste devient une note, prise dans l’accord qu’on y entend à cet instant. Une main lointaine ne peut donc pas jouer faux non plus, seulement un peu tard. Un balayage de harpe garde son rythme quoi que fasse le réseau.

### Ce que ça donne

| Mesure                                               | Résultat                                                          |
| ---------------------------------------------------- | ----------------------------------------------------------------- |
| Écart entre deux téléphones qui jouent la même note  | médiane de 0,1 à 2,3 ms selon les essais, 5,7 ms au pire          |
| Téléphone retardé exprès de 180 ms                   | 180,0 ms mesurés et corrigés par l’accordage                      |
| Temps de dessin d’une image avec quarante téléphones | 1,3 à 1,5 ms en médiane, 7,1 ms au pire, pour 16,7 ms disponibles |
| Note jouée de loin, sur un réseau qui met 55 ms      | entendue 58 à 64 ms plus tard                                     |

Ces mesures viennent d’un seul ordinateur (Apple M1), où des pages Chrome tiennent le rôle des téléphones, et où le micro est remplacé par une boucle. `npm run test:e2e` refait les deux premières. Le pire écart vient d’un essai sur un ordinateur débordé par d’autres programmes, où la médiane est montée à 5,6 ms. Dans une vraie salle s’ajoutent le Wi-Fi, les haut-parleurs et la vitesse du son : trois mètres d’écart valent déjà 9 ms.

Le bouton « Coulisses » montre ces horloges en direct pendant le concert.

## Une salle, trois maisons

Qui est là, qui tient quel instrument, où en est la musique : tout cela tient dans [une classe](shared/room.ts) qui ne connaît ni le réseau ni le navigateur.

- **Sur votre propre serveur**, elle vit dans la mémoire d’un petit [programme Node](server/server.ts), qui sert aussi la page. C’est ainsi que tourne [tutti.fabienjegu.fr](https://tutti.fabienjegu.fr/fr/).
- **Sur Cloudflare**, elle vit dans un [Durable Object](worker/index.ts). Il y en a un par salle, qui s’endort quand plus personne ne parle.
- **Sans serveur**, la même classe tourne dans l’onglet. C’est pour cela que la page joue aussi sur un simple hébergement de fichiers. Si le serveur est seulement lent à répondre, le concert commence dans l’onglet, puis passe en ligne tout seul.

```
shared/    la salle, la musique et le protocole, sans navigateur ni serveur
src/       la scène, les instruments, le son
src/i18n/  tous les textes de la page, en anglais et en français
server/    la page et ses salles, sur Node
worker/    les mêmes salles, sur Cloudflare
deploy/    l’image Docker et le cluster Kubernetes
test/      tests unitaires
e2e/       tests dans de vrais navigateurs : scène, téléphones, accordage, langues
scripts/   les sons, le film et les images de cette page
```

Pas de framework : TypeScript, Canvas et Web Audio. À l’exécution, les seules dépendances sont une police, un générateur de QR codes et, sur le serveur Node, `ws` pour les WebSockets.

## Mettre en ligne

**Sur votre propre serveur**, avec [Docker](https://www.docker.com) :

```sh
docker build -f deploy/Dockerfile -t tutti .
docker run -p 8080:8080 tutti
```

Sans Docker, `npm run build:node && npm start` fait la même chose. Placez devant un proxy HTTPS qui laisse passer les WebSockets et conserve l’en-tête `Host` : les navigateurs n’autorisent le micro, donc l’accordage, qu’en HTTPS. Pour un cluster Kubernetes avec Traefik et cert-manager, [deploy.sh](deploy/deploy.sh) et [k8s.yaml](deploy/k8s.yaml) sont les fichiers qui font tourner tutti.fabienjegu.fr. Lancez une seule copie, car les salles vivent dans sa mémoire. Donnez à `ROOMS_FILE` le chemin d’un fichier où les noter, et les concerts reprennent où ils en étaient après un redémarrage.

**Sur Cloudflare**, dont l’[offre gratuite](https://developers.cloudflare.com/durable-objects/platform/pricing/) comprend les Durable Objects :

```sh
npx cf auth login   # la première fois
npm run deploy
```

**En solo**, sans les téléphones, sur n’importe quel hébergement de fichiers : lancez `npm run build:pages` et tout est dans `dist`. [Une copie de la page](https://harkham.github.io/tutti/fr/) vit ainsi sur GitHub Pages, mise à jour par [chaque version](CONTRIBUTING.fr.md#comment-sort-une-version).

Dans une copie de ce projet, remplacez `homepage` et `repository` dans `package.json` par vos propres adresses. Les liens partagés ont besoin de la première pour afficher leur image, et les Coulisses de la seconde pour mener au code.

Un lien partagé s’annonce en anglais. Ajoutez `fr/` à l’adresse pour qu’il s’annonce en français.

## Contribuer

Les commandes, le format des commits et la sortie d’une version sont dans [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md).

## Crédits

- Sons : [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) de Versilian Studios, domaine public (CC0). [122 échantillons](scripts/build-samples.mjs) en tout, 2 Mo.
- Police : [Archivo](https://github.com/Omnibus-Type/Archivo) d’Omnibus-Type, licence OFL.
- Musique : Pachelbel, Grieg et Satie sont dans le domaine public.

Le code est sous [licence MIT](LICENSE).
