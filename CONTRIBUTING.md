# Contributing

[Lire en français](CONTRIBUTING.fr.md)

```sh
npm install   # also turns on the check of commit messages
npm run dev
```

Before opening a PR: `npm run build && npm run check && npm test && npm run test:e2e`. The last command drives the Chrome installed on your computer.

## Two languages

Every text on the page exists in English and in French, in `src/i18n`. If you add one to `en.ts`, `npm run check` fails until `fr.ts` has it too. The README and this guide also exist in both languages: change both.

Code, comments, commits and the `CHANGELOG.md` are in English only.

## Commit messages

The version number and the `CHANGELOG.md` are drawn from the commit messages, **written in English** in the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) format.

| Message                                                      | Effect on the version                              |
| ------------------------------------------------------------ | -------------------------------------------------- |
| `fix: start the sound on iPhone`                             | 1.4.2 → 1.4.3 (the same for `perf:` and `revert:`) |
| `feat(stage): add the clarinet`                              | 1.4.2 → 1.5.0                                      |
| `feat!: change the room format`                              | 1.4.2 → 2.0.0                                      |
| `docs:` `test:` `refactor:` `style:` `build:` `ci:` `chore:` | none                                               |

A breaking change can also be explained at the end of the message:

```
feat: change the room format

BREAKING CHANGE: pages opened before the update must be reloaded.
```

**No space before the colon**: release-please would skip the commit without a word. A hook refuses such messages as you commit, and the CI checks the title and the commits of every PR.

As long as the version is below 1.0.0, a breaking change only raises the middle number (0.1.0 → 0.2.0).

## How a version comes out

Nobody edits a version number or creates a tag by hand: [release-please](https://github.com/googleapis/release-please) does it.

1. Changes land on `main`, preferably through a PR and “Squash and merge”. The tests run.
2. If they pass, a PR named `chore(main): release X.Y.Z` is opened, or updated. It holds the new number and the new section of the `CHANGELOG.md`.
3. It can wait. Each change that lands on `main` is added to it.
4. Merging it is the decision to release. The tests run again, then the `vX.Y.Z` tag and the GitHub release are created, and the [solo copy](https://harkham.github.io/tutti/) on GitHub Pages is updated.
5. To put it on [tutti.fabienjegu.fr](https://tutti.fabienjegu.fr/), run `deploy/deploy.sh` on `main`, at a time when nobody is playing.

`package.json` is the only place where the number is written. The build reads it, and the page shows it at the bottom of Backstage, with the short hash of the commit.

On the release PR, the checks wait for a click on “Approve workflows to run”, because a workflow opened it. They are optional: the same ones run on `main` after the merge, before anything is released.

The `CHANGELOG.md` and `.release-please-manifest.json` are written by release-please, in its own style. They are left out of Biome in `biome.json`: otherwise the CI would fail after every release.

To choose a number yourself, for 1.0.0 say:

```sh
git commit --allow-empty -m "chore: declare the project stable" -m "Release-As: 1.0.0"
```

### Settings on GitHub, once

- **Settings > Actions > General > Workflow permissions**: tick “Allow GitHub Actions to create and approve pull requests”. Without it, step 2 fails.
- To put each release online with GitHub Pages:
  - **Settings > Pages > Source**: choose “GitHub Actions”;
  - **Settings > Secrets and variables > Actions > Variables**: add `DEPLOY_PAGES` with the value `true`. Without it, nothing is deployed.
  - To put `main` online between two releases, run the “Release” workflow by hand from the Actions tab.

## Remaking the film and the images of the README

```sh
npm run film                 # docs/<language>/film.webp, and film.mp4 with the sound
npm run film -- --only fr    # a single language
npm run film -- --draft      # a quick try, in the temporary folder
npm run film -- --posters    # the still images, including those of shared links
```

The film needs [ffmpeg](https://ffmpeg.org), in the `PATH` or given by the `FFMPEG` variable. It is not a screen capture: the real application runs with a virtual clock, network and sound card, moved forward [frame by frame](scripts/film/time.js). The result is smooth on any machine. Remake it when the interface changes. Its QR code leads to the `homepage` of `package.json`: whoever scans it gets a stage of their own.

A README only plays a film that GitHub hosts. To replace the one with the sound, drop each `film.mp4` into the description of a PR, save it, then put the address that GitHub gives it in the README of the same language.
