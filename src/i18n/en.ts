import type { InstrumentId } from '../../shared/instruments'
import type { PieceId } from '../../shared/music/pieces'
import type { Refusal } from '../../shared/protocol'

interface InstrumentWords {
  /** Short name, written on the stage. */
  label: string
  /** With its article: “the harp”. */
  the: string
  /** What the musician is told to do. */
  hint: string
}

export const en = {
  itself: 'English',
  name: 'Tutti',
  /** The name as the stage draws it: “all together” spread wide, the pocket squeezed. */
  masthead: [
    { word: 'Tutti', narrow: false },
    { word: 'pocket orchestra', narrow: true },
  ],

  stage: {
    /** Fixed texts and accessible names, each under the `data-ref` of its element. */
    text: {
      pieceLegend: 'Piece',
      codeLabel: 'Room code: ',
      dynamicsLabel: 'Dynamics',
      tempoLabel: 'Tempo',
      invite: 'Invite',
      tune: 'Tune',
      backstage: 'Backstage',
      full: 'Full screen',
      tuneTitle: 'Tune the orchestra',
      tuneGo: 'Listen to the room',
      tuneClose: 'Close',
      share: 'Copy the link',
      inviteClose: 'Close',
      join: 'I have a code',
      joinTitle: 'Join an orchestra',
      joinLabel: 'Room code, or the link you were sent',
      joinGo: 'Join',
      joinClose: 'Close',
    },
    labels: {
      conduct: 'Conduct',
      tools: 'Tools',
      seats: 'Take a musician’s seat',
      panel: 'Backstage',
      inviteDialog: 'Invite musicians',
      qr: 'Join the orchestra with this link',
      inviteQr: 'Join the orchestra with this link',
    },
    start: 'Start the orchestra',
    rejoin: 'Resume the concert',
    pause: 'Pause',
    resume: 'Resume',
    playThe: (the: string) => `Play ${the}`,
    tempo: (name: string, bpm: number) => `${name}, ${bpm} beats per minute`,

    welcome: 'Nine musicians are playing on this screen. A phone, or a friend far away, can take the place of any one of them.',
    /** The same, on plain file hosting: without a server, no phone can join. */
    welcomeAlone: 'Nine musicians are playing on this screen. You can take the place of any one of them.',
    scanOrClick: 'Scan the code to take a seat. On\u00a0your\u00a0own? Click an instrument to play it.',
    pick: 'Pick an instrument to play it yourself.',
    guest: 'The other musicians play on. Give the seat back whenever you like.',

    guests: (n: number) => (n === 1 ? '1 guest in the orchestra' : `${n} guests in the orchestra`),
    noGuests: 'No guests yet',
    solo: 'Solo room, no server',
    awaited: 'The code will appear as soon as the server answers.',
    lost: 'Connection lost. Reconnecting…',
    outdated: 'This page is out of date. Reload it.',

    scan: (code: string) => `In the room, scan this code. Far away or on a computer, open the link. Room ${code}.`,
    badCode: 'A code is four letters long, without vowels.',
    /** On the computer of a musician who has joined. */
    visit: 'Click an instrument to change seats.',
    withYou: (n: number) => (n === 1 ? 'You and 1 other guest' : `You and ${n} other guests`),
    onlyYou: 'You are the first guest',
    copied: 'Link copied',
    /** What “Invite” says on plain file hosting. */
    elsewhere: {
      why: 'This page has no server, so phones cannot join it. Run the orchestra on your own computer: every phone on your Wi-Fi will be able to scan its code.',
      how: 'See how to run it',
      /** The page that tells how, inside the repository. */
      guide: '#run-it-at-home',
    },
  },

  tuning: {
    how: 'Each phone will chirp in turn. This computer’s microphone measures the delays no clock can see, such as a Bluetooth speaker’s, and corrects them. Set the phones down, volume up.',
    noMicrophone:
      'Browsers only open the microphone on https pages or on localhost. Open the stage at one of those addresses to tune the orchestra.',
    thisScreen: 'This screen',
    gone: 'Gone',
    chirping: (name: string) => `${name} chirps…`,
    heard: (name: string, ms: string) => `${name}: ${ms} earlier`,
    unheard: (name: string) => `${name}: not heard`,
    done: 'The orchestra is in tune. Close this and resume the music.',
    missed: 'The microphone missed some phones. Move them closer, turn them up, then try again.',
    blocked: 'The microphone is blocked. Allow it in the browser’s address bar, then try again.',
    failed: (why: string) => `Tuning failed: ${why}`,
    noAnswer: 'the room did not answer.',
    unknown: 'unknown reason.',
  },

  backstage: {
    title: 'Backstage',
    online:
      'Each device works out the room’s time from round trips, then schedules its notes ahead on its own sound card. The network carries times, never sound.',
    solo: 'There is no server behind this page: the room runs in this tab, on exactly the same code.',
    chart: 'How far each measurement lies from the time agreed on',
    caption: (reach: string) =>
      `How far each measurement lies from the time agreed on, within ${reach}. The large dots made the fastest trips: they are the ones that count.`,
    within: (ms: string) => `±${ms}`,
    roundTrip: 'Best round trip',
    uncertainty: 'Clock uncertainty',
    drift: 'Quartz drift',
    delay: 'Sound card delay',
    muted: 'sound is off',
    columns: ['Musician', 'Instrument', 'Round trip', 'Clock', 'Tuned'],
    thisScreen: 'this screen',
    untuned: 'no',
    afar: 'far away',
    source: 'Read the code',
  },

  player: {
    title: 'Your instrument',
    swap: 'Change instrument',
    close: 'Give the seat back',
    choose: 'Choose an instrument',
    current: '(yours)',
    here: 'You are playing on this screen',
    nickname: (name: string) => `On stage, you are ${name}`,
    keys: 'Or press the keys shown.',

    lost: 'Connection lost. Reconnecting…',
    asleep: 'Tap the screen to turn the sound back on.',
    loading: 'Loading the sound…',
    failed: 'The sound could not be loaded. Trying again…',
    abandoned: 'The stage screen has gone dark. The music goes on without a conductor.',
    alone: 'The stage screen has gone dark. You can play without a conductor.',
    waiting: 'The orchestra is waiting for the conductor. You can already play.',
    following: 'The instrument is following the score. Touch it to take over.',
    playing: 'It is in your hands.',
  },

  door: {
    seeking: 'Finding you a seat…',
    noAnswer: 'No answer from the room. Trying again…',
    youPlay: (name: string) => `${name}, you play`,
    where: 'Turn the volume up. In the room, your device only plays your instrument. Elsewhere, it plays the whole orchestra.',
    here: 'I am in the room',
    afar: 'I am somewhere else',
    home: 'Open a stage of your own',
    refusals: {
      empty: ['This room is empty', 'The concert is over, or the code is incomplete. Check the one on the first screen.'],
      full: ['The room is full', 'Every seat is taken. Wait for one to free up, then reload the page.'],
      taken: ['This seat is taken', 'Reload the page to get another one.'],
      version: ['Outdated page', 'Reload the page to catch up with the orchestra.'],
    } satisfies Record<Refusal, [title: string, text: string]>,
  },

  pieces: {
    canon: 'Canon in D',
    'mountain-king': 'In the Hall of the Mountain King',
    gymnopedie: 'Gymnopédie No. 1',
  } satisfies Record<PieceId, string>,

  instruments: {
    violin: { label: 'Violins', the: 'the violins', hint: 'Slide back and forth like a bow. The faster, the louder.' },
    cello: { label: 'Cellos', the: 'the cellos', hint: 'Slide slowly, like a long bow.' },
    harp: { label: 'Harp', the: 'the harp', hint: 'Sweep across the strings, one way then the other.' },
    flute: { label: 'Flute', the: 'the flute', hint: 'Hold and slide. The further right, the stronger the breath.' },
    bass: { label: 'Double bass', the: 'the double bass', hint: 'Pluck a string. Hold to walk on the beat.' },
    glockenspiel: { label: 'Glockenspiel', the: 'the glockenspiel', hint: 'Tap the bars. Hold to chime in time.' },
    marimba: { label: 'Marimba', the: 'the marimba', hint: 'Strike the bars. Hold and slide to roll.' },
    horn: { label: 'Horn', the: 'the horn', hint: 'Hold, and the sound swells. Release to let it go.' },
    timpani: { label: 'Timpani', the: 'the timpani', hint: 'Strike a drum. Hold for a roll.' },
  } satisfies Record<InstrumentId, InstrumentWords>,
}

export type Words = typeof en
