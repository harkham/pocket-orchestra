import type { Words } from './en'

export const fr: Words = {
  itself: 'Français',
  name: 'Orchestre de poche',
  masthead: [
    { word: 'Orchestre', narrow: false },
    { word: 'de poche', narrow: true },
  ],

  stage: {
    text: {
      pieceLegend: 'Morceau',
      codeLabel: 'Code de la salle\u00a0: ',
      dynamicsLabel: 'Nuance',
      tempoLabel: 'Tempo',
      invite: 'Inviter',
      tune: 'Accorder',
      backstage: 'Coulisses',
      full: 'Plein écran',
      tuneTitle: 'Accorder l’orchestre',
      tuneGo: 'Écouter la salle',
      tuneClose: 'Fermer',
      share: 'Copier le lien',
      inviteClose: 'Fermer',
    },
    labels: {
      conduct: 'Diriger',
      tools: 'Outils',
      seats: 'Prendre la place d’un musicien',
      panel: 'Coulisses',
      inviteDialog: 'Inviter des musiciens',
      qr: 'Rejoindre l’orchestre avec ce lien',
      inviteQr: 'Rejoindre l’orchestre avec ce lien',
    },
    start: 'Lancer l’orchestre',
    rejoin: 'Reprendre le concert',
    pause: 'Mettre en pause',
    resume: 'Reprendre',
    playThe: (the) => `Jouer ${the}`,
    tempo: (name, bpm) => `${name}, ${bpm} battements par minute`,

    welcome: 'Neuf musiciens jouent sur cet écran. Votre téléphone peut prendre la place de l’un d’eux.',
    welcomeAlone: 'Neuf musiciens jouent sur cet écran. Vous pouvez prendre la place de l’un d’eux.',
    scanOrClick: 'Scannez le code pour prendre une place. Seul\u00a0ici\u00a0? Cliquez sur un instrument pour le jouer.',
    pick: 'Choisissez un instrument pour prendre sa place.',
    guest: 'Les autres musiciens continuent. Rendez la place quand vous voulez.',

    phones: (n) => (n === 1 ? '1 téléphone dans l’orchestre' : `${n} téléphones dans l’orchestre`),
    noPhones: 'Aucun téléphone pour l’instant',
    solo: 'Salle solo, sans serveur',
    awaited: 'Le code s’affichera dès que le serveur répondra.',
    lost: 'Connexion perdue. On revient…',
    outdated: 'Cette page est périmée. Rechargez-la.',

    scan: (code) => `Scannez ce code avec un autre téléphone, ou envoyez le lien. Salle ${code}.`,
    copied: 'Lien copié',
    elsewhere: {
      why: 'Cette page n’a pas de serveur\u00a0: aucun téléphone ne peut la rejoindre. Lancez l’orchestre sur votre ordinateur, et tous ceux de votre Wi-Fi pourront scanner son code.',
      how: 'Voir comment faire',
      guide: '/blob/main/README.fr.md#le-lancer-chez-vous',
    },
  },

  tuning: {
    how: 'Chaque téléphone va siffler à son tour. Le micro de cet ordinateur mesure les retards que les horloges ne voient pas, comme celui d’une enceinte Bluetooth, et les corrige. Posez les téléphones, volume monté.',
    noMicrophone:
      'Le navigateur réserve le micro aux pages en https ou à localhost. Ouvrez la scène à une de ces adresses pour accorder l’orchestre.',
    thisScreen: 'Cet écran',
    gone: 'Parti',
    chirping: (name) => `${name} siffle…`,
    heard: (name, ms) => `${name}\u00a0: avancé de ${ms}`,
    unheard: (name) => `${name}\u00a0: pas entendu`,
    done: 'L’orchestre est accordé. Fermez et reprenez la musique.',
    missed: 'Rapprochez les téléphones que le micro n’a pas entendus, montez leur volume, puis recommencez.',
    blocked: 'Le micro est bloqué. Autorisez-le dans la barre d’adresse du navigateur, puis recommencez.',
    failed: (why) => `L’accordage a échoué\u00a0: ${why}`,
    noAnswer: 'la salle ne répond pas.',
    unknown: 'raison inconnue.',
  },

  backstage: {
    title: 'Coulisses',
    online:
      'Chaque appareil estime l’heure de la salle par allers-retours, puis programme ses notes à l’avance sur sa propre carte son. Le réseau transporte des dates, jamais du son.',
    solo: 'Aucun serveur derrière cette page\u00a0: la salle tourne dans cet onglet, avec exactement le même code.',
    chart: 'Écart de chaque mesure à l’heure retenue',
    caption: (reach) =>
      `Écart de chaque mesure à l’heure retenue, sur ${reach}. Les gros points ont fait le trajet le plus rapide\u00a0: ce sont eux qui comptent.`,
    within: (ms) => `±\u00a0${ms}`,
    roundTrip: 'Meilleur aller-retour',
    uncertainty: 'Incertitude de l’horloge',
    drift: 'Dérive du quartz',
    delay: 'Retard de la carte son',
    muted: 'son coupé',
    columns: ['Musicien', 'Instrument', 'Aller-retour', 'Horloge', 'Accordé'],
    thisScreen: 'cet écran',
    untuned: 'non',
    source: 'Lire le code',
  },

  player: {
    title: 'Votre instrument',
    swap: 'Changer d’instrument',
    close: 'Rendre la place',
    choose: 'Choisir un instrument',
    current: '(le vôtre)',
    here: 'Vous jouez sur cet écran',
    nickname: (name) => `Sur la scène, vous êtes ${name}`,
    keys: 'Au clavier\u00a0: touches de la rangée du milieu.',

    lost: 'Connexion perdue. On revient…',
    asleep: 'Touchez l’écran pour rallumer le son.',
    loading: 'Chargement du son…',
    failed: 'Le son n’a pas pu être chargé. Nouvel essai…',
    abandoned: 'L’écran de la scène s’est éteint. La musique continue sans chef.',
    alone: 'L’écran de la scène s’est éteint. Vous pouvez jouer sans chef.',
    waiting: 'L’orchestre attend le chef. Vous pouvez déjà jouer.',
    following: 'L’instrument suit la partition. Touchez-le pour prendre la main.',
    playing: 'Vous avez la main.',
  },

  door: {
    seeking: 'On vous cherche une place…',
    noAnswer: 'Pas de réponse de la salle. Nouvel essai…',
    youPlay: (name) => `${name}, vous jouez`,
    volume: 'Montez le volume de votre téléphone.',
    enter: 'Entrer en scène',
    refusals: {
      empty: ['Cette salle est vide', 'Le concert est terminé, ou le code est incomplet. Scannez de nouveau celui de l’écran.'],
      full: ['La salle est pleine', 'Tous les pupitres sont pris. Attendez qu’une place se libère, puis rechargez la page.'],
      taken: ['Cette place est prise', 'Rechargez la page pour en obtenir une autre.'],
      version: ['Page périmée', 'Rechargez la page pour récupérer la version de l’orchestre.'],
    },
  },

  pieces: {
    canon: 'Canon en ré',
    'mountain-king': 'Dans l’antre du roi de la montagne',
    gymnopedie: 'Première Gymnopédie',
  },

  instruments: {
    violin: { label: 'Violons', the: 'les violons', hint: 'Frottez comme avec un archet. Plus vite, plus fort.' },
    cello: { label: 'Violoncelles', the: 'les violoncelles', hint: 'Frottez lentement, comme avec un grand archet.' },
    harp: { label: 'Harpe', the: 'la harpe', hint: 'Balayez les cordes, dans un sens puis dans l’autre.' },
    flute: { label: 'Flûte', the: 'la flûte', hint: 'Restez appuyé et glissez. À droite, le souffle est plus fort.' },
    bass: {
      label: 'Contrebasse',
      the: 'la contrebasse',
      hint: 'Pincez une corde. Restez appuyé pour marcher sur le temps.',
    },
    glockenspiel: {
      label: 'Glockenspiel',
      the: 'le glockenspiel',
      hint: 'Touchez les lames. Restez appuyé pour les faire tinter en mesure.',
    },
    marimba: { label: 'Marimba', the: 'le marimba', hint: 'Frappez les lames. Restez appuyé et glissez pour rouler.' },
    horn: { label: 'Cor', the: 'le cor', hint: 'Restez appuyé\u00a0: le son enfle. Relâchez pour le laisser partir.' },
    timpani: { label: 'Timbales', the: 'les timbales', hint: 'Frappez une peau. Restez appuyé pour le roulement.' },
  },
}
