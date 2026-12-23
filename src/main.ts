import './ui/style.css'

const app = document.getElementById('app') as HTMLElement
const code = /^#([A-Za-z]{4})$/.exec(location.hash)?.[1]?.toUpperCase()

// A phone has no need to load the stage, nor the stage the phone. Without a server, a code opens no room:
// whoever scans the one in the film gets an orchestra to themselves.
if (code && __SERVER__) import('./player/phone').then((m) => m.mountPhone(app, code))
else import('./stage/stage').then((m) => m.mountStage(app))

addEventListener('hashchange', () => location.reload())
