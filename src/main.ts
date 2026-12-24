import './ui/style.css'

const app = document.getElementById('app') as HTMLElement
// Rooms draw their codes without vowels. The film shows OPUS, which is no room: whoever scans it gets a stage of their own.
const code = /^#([B-DF-HJ-NP-TV-Z]{4})$/i.exec(location.hash)?.[1]?.toUpperCase()

// A phone has no need to load the stage, nor the stage the phone. Without a server, no code opens a room.
if (code && __SERVER__) import('./player/phone').then((m) => m.mountPhone(app, code))
else import('./stage/stage').then((m) => m.mountStage(app))

addEventListener('hashchange', () => location.reload())
