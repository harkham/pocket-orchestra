/** Version from package.json and short commit, written in at build time. */
declare const __VERSION__: string
declare const __COMMIT__: string
/** The “repository” field of package.json; empty when there is none. */
declare const __REPOSITORY__: string
/** Whether the page was built along with the rooms' server. On plain file hosting (`--mode pages`), it was not. */
declare const __SERVER__: boolean
/** This machine's address on the local network, in development; empty otherwise. */
declare const __LAN__: string
