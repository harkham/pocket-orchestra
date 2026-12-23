/** Orchestral nicknames: enough to spot yourself on the screen, with no keyboard and no account. */
export const NAMES = [
  'Allegro',
  'Vivace',
  'Dolce',
  'Presto',
  'Cantabile',
  'Scherzo',
  'Rubato',
  'Andante',
  'Fuoco',
  'Grazioso',
  'Legato',
  'Staccato',
  'Maestoso',
  'Tremolo',
  'Largo',
  'Con brio',
  'Sforzando',
  'Giocoso',
  'Tenuto',
  'Mosso',
  'Leggiero',
  'Agitato',
  'Sostenuto',
  'Animato',
  'Pizzicato',
  'Tranquillo',
  'Arpeggio',
  'Crescendo',
  'Rondo',
  'Espressivo',
  'Affettuoso',
  'Moderato',
  'Marcato',
  'Appassionato',
  'Semplice',
  'Brillante',
  'Glissando',
  'Spiccato',
  'Toccata',
  'Adagio',
] as const

export function pickName(taken: ReadonlySet<string>, random: () => number): string {
  const free = NAMES.filter((n) => !taken.has(n))
  if (free.length > 0) return free[Math.floor(random() * free.length)] as string
  for (let i = 2; ; i++) {
    const round = NAMES.map((n) => `${n} ${i}`).filter((n) => !taken.has(n))
    if (round.length > 0) return round[Math.floor(random() * round.length)] as string
  }
}

const KNOWN: ReadonlySet<string> = new Set(NAMES)

/** A name is shown large in front of everyone: we only accept those on the list, numbered or not. */
export const isNickname = (v: unknown): v is string => typeof v === 'string' && KNOWN.has(v.replace(/ \d{1,2}$/, ''))
