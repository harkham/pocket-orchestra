# Tutti

_Tutti_, “all together” in Italian, is what a score says when the whole orchestra comes in. This one fits in your pockets.

[Lire en français](README.fr.md)

<p><img src="docs/en/film.webp" width="960" alt="Nine instruments drawn as arcs around a QR code. A phone scans the code and takes the harp, two more take the violins and the marimba, then forty phones fill the stage."></p>

**[Start the orchestra on a computer: tutti.fabienjegu.fr](https://tutti.fabienjegu.fr/)**, with the sound on, and have the phones around you scan the code.

<details>
<summary>Or watch this film with its sound (26 seconds, GitHub starts it muted)</summary>

https://github.com/user-attachments/assets/9e044a8a-d030-4003-8e20-f6baf288c441

</details>

Nine musicians play on a screen. Scan the QR code and you take the seat of one of them: the instrument leaves the screen and comes out of your phone, in time with all the others.

**On your own?** The page works just as well. Click an instrument and you play it with the mouse, a finger or the keyboard, while the other eight carry on.

**Far apart?** Send the link, or read the four-letter code out to your friend, who types it in under “I have a code”. At the door, they say they are somewhere else: their computer or phone then plays the whole orchestra, and each of you hears what the other plays.

## Run it at home

You need [Node](https://nodejs.org) 22.19 or later.

```sh
git clone https://github.com/harkham/tutti.git
cd tutti
npm install
npm run dev
```

Open <http://localhost:5173> and start the orchestra. The QR code points to your computer on the local network: any phone on the same Wi-Fi can scan it, with nothing to install.

The page speaks English and French. Each device shows it in its own language, and a button switches it without interrupting the music.

## Nine instruments, nine gestures

<p><img src="docs/en/instruments.png" width="830" alt="Glockenspiel: tap the bars. Marimba: strike, hold to roll. Horn: hold, and the sound swells. Timpani: strike a drum. Harp: sweep across the strings. Flute: hold and slide. Double bass: pluck a string. Violins and cellos: slide like a bow."></p>

There are no wrong notes. Your finger picks a pitch, and that pitch always belongs to the chord of the moment. Percussion snaps to the sixteenth note. Let go of the instrument, and two bars later it goes back to its score.

On the program: Pachelbel’s _Canon in D_, Grieg’s _In the Hall of the Mountain King_ and Satie’s _Gymnopédie No. 1_, [arranged](shared/music/pieces.ts) for these nine instruments. The piece, the tempo and the dynamics are conducted from the screen.

## How forty phones play together

The network never carries sound, only times.

<p><img src="docs/en/cue.png" width="830" alt="The room announces a new tempo in 450 milliseconds. The message takes 14, 62 and 155 milliseconds to reach three phones, and each of them waits for the same moment so that they all change together."></p>

1. **A shared clock.** Each phone trades timestamped messages with the room, and works out how far off its own [clock](src/net/clock.ts) is and how fast it drifts. Quick round trips count for more than slow ones, as in NTP.
2. **The whole score in every pocket.** To know where the music is, a phone only needs [one landmark](shared/transport.ts): “at this time we were on beat 64, at 88 beats per minute”.
3. **Notes scheduled, not triggered.** Every note is [placed in advance](src/audio/performer.ts) on the sound card’s clock. A page that slows down does not make the music stumble.
4. **Timed orders.** A pause or a new tempo takes effect 450 ms later, a new piece at the next bar, and always at the same instant for everyone.
5. **Tuning by microphone.** No clock can see the delay between the sound card and the air, which often exceeds 100 ms on a Bluetooth speaker. “Tune” makes each phone [chirp](src/audio/chirp.ts) in turn. The computer’s microphone measures the gaps, and each phone receives its correction.

When you play, the sound leaves your phone without waiting for the network. When your phone locks, the screen takes over its part, then gives it back when the phone wakes up.

### When someone plays from afar

In a room, the air mixes the instruments: each device plays its own, and only that. Someone far away hears none of it, so [their device](src/audio/ensemble.ts) plays all nine parts from the score.

When a musician takes over, their gestures travel, not their sound: position, strength, time and which finger. The [other side](src/audio/echo.ts) turns each one into a note, in the chord being heard there at that instant. So a distant hand cannot play a wrong note either, only a slightly late one. A sweep of the harp keeps its rhythm whatever the network does.

### How well it works

| Measurement                                          | Result                                                               |
| ---------------------------------------------------- | -------------------------------------------------------------------- |
| Gap between two phones playing the same note         | median from 0.1 to 2.3 ms depending on the run, 5.7 ms at worst      |
| A phone delayed by 180 ms on purpose                 | 180.0 ms measured and corrected by the tuning                        |
| Time to draw a frame with forty phones               | median from 1.3 to 1.5 ms, 7.1 ms at worst, out of 16.7 ms available |
| Note played from afar, on a network that takes 55 ms | heard 58 to 64 ms later                                              |

These figures come from a single computer (Apple M1), where Chrome pages play the part of the phones and a loopback replaces the microphone. `npm run test:e2e` repeats the first two. The worst gap comes from a run on a computer swamped by other programs, where the median rose to 5.6 ms. A real room adds the Wi-Fi, the loudspeakers and the speed of sound: standing three meters apart already costs 9 ms.

The “Backstage” button shows these clocks live during the concert.

## One room, three homes

Who is there, who holds which instrument, where the music is: all of it fits in [one class](shared/room.ts) that knows nothing about the network or the browser.

- **On a server of your own**, it lives in the memory of a small [Node program](server/server.ts), which also serves the page. This is how [tutti.fabienjegu.fr](https://tutti.fabienjegu.fr/) runs.
- **On Cloudflare**, it lives in a [Durable Object](worker/index.ts). There is one per room, and it falls asleep when nobody is talking.
- **Without a server**, the same class runs in the tab. That is why the page also plays on plain file hosting. If the server is only slow to answer, the concert starts in the tab, then moves online by itself.

```
shared/    the room, the music and the protocol, without browser or server
src/       the stage, the instruments, the sound
src/i18n/  every text on the page, in English and in French
server/    the page and its rooms, on Node
worker/    the same rooms, on Cloudflare
deploy/    the Docker image and the Kubernetes cluster
test/      unit tests
e2e/       tests in real browsers: stage, phones, tuning, languages
scripts/   the sounds, the film and the images of this page
```

No framework: TypeScript, Canvas and Web Audio. At run time, the only dependencies are a typeface, a QR code generator and, on the Node server, `ws` for WebSockets.

## Put it online

**On a server of your own**, with [Docker](https://www.docker.com):

```sh
docker build -f deploy/Dockerfile -t tutti .
docker run -p 8080:8080 tutti
```

Without Docker, `npm run build:node && npm start` does the same. Put an HTTPS proxy in front, one that lets WebSockets through and keeps the `Host` header: browsers only allow the microphone, and so the tuning, over HTTPS. For a Kubernetes cluster with Traefik and cert-manager, [deploy.sh](deploy/deploy.sh) and [k8s.yaml](deploy/k8s.yaml) are the files behind tutti.fabienjegu.fr. Run a single copy, since the rooms live in its memory. Give `ROOMS_FILE` the path of a file to write them down in, and concerts pick up where they were after a restart.

**On Cloudflare**, whose [free plan](https://developers.cloudflare.com/durable-objects/platform/pricing/) includes Durable Objects:

```sh
npx cf auth login   # the first time
npm run deploy
```

**Solo**, without the phones, on any file host: run `npm run build:pages` and everything is in `dist`. [A copy of the page](https://harkham.github.io/tutti/) lives this way on GitHub Pages, updated by [each version](CONTRIBUTING.md#how-a-version-comes-out).

In a copy of this project, replace `homepage` and `repository` in `package.json` with your own addresses. Shared links need the first to show their picture, and Backstage needs the second to lead to the code.

A shared link introduces itself in English. Add `fr/` to the address to have it do so in French.

## Contributing

The commands, the commit format and the way a version comes out are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

- Sounds: [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) by Versilian Studios, public domain (CC0). [122 samples](scripts/build-samples.mjs) in all, 2 MB.
- Typeface: [Archivo](https://github.com/Omnibus-Type/Archivo) by Omnibus-Type, OFL license.
- Music: Pachelbel, Grieg and Satie are in the public domain.

The code is under the [MIT license](LICENSE).
