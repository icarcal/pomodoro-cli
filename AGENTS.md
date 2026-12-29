# AGENTS.md

Guide for coding agents and contributors working on `pomodoro-cli`, a Pomodoro timer for the terminal.

## Setup

- Node.js 22.22.2+, 24.15+ or 26+ (see `engines` in `package.json`)
- `npm ci` installs the dependencies
- `node index.js -t 1` runs a one-minute timer
- There is no build step

## Code

CommonJS, no TypeScript.

| Path | Purpose |
|---|---|
| `index.js` | Entry point: options, progress bar, notification, sound, shell commands |
| `models/pomodoro.js` | Timer lengths, end messages and elapsed time; exports one shared instance |
| `helpers/pad.js` | Pads numbers for the `mm:ss` display |
| `images/pomodoro.png` | Notification icon |
| `.github/workflows/publish.yml` | Publishes to npm when a version tag is pushed |

## Things to know

- Methods on `Pomodoro.prototype` must be regular functions. With arrow functions `this` is not the instance, which once left every notification without a message.
- Do not call `process.exit()` right after `notifier.notify()`. On Windows the notifier starts asynchronously, so exit from its callback.
- The bar's `callback` must stop the interval, or every later tick ends the timer again.
- The bar only draws in a real terminal. With piped output, a silent run is normal.
- `--start-command`, `--end-command` and `--interrupt-command` run in a shell on purpose. Never pass them anything the user did not type.
- `-a, --add-task` is accepted but does nothing yet.
- Timers of an hour or more run for the right time, but the display drops the hours (`-t 90` shows `30:00`).

## Style

- 2 spaces in JavaScript, single quotes, semicolons, LF line endings
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), for example `fix: show the notification`
- When options change, update the options table in `README.md`

## Dependencies

- Runtime packages go in `dependencies`, tooling in `devDependencies`.
- The repo has both `package-lock.json` and `yarn.lock`. Update them together.
- Keep `colors` pinned to `1.4.0`. Later 1.4.x releases were sabotaged.

## Checks before a pull request

There is no automated test suite, and `npm test` fails on purpose. Run these by hand:

```sh
node index.js --version
node index.js --help
node index.js -t 1 --end-command "echo done > end.txt"
npm audit
npm pack --dry-run
```

The one-minute timer must draw the bar, show a notification, create `end.txt` and exit with code 0. Delete `end.txt` afterwards. `npm pack` must list only files that users need; the list comes from `files` in `package.json`.

## Release

Pushing a version tag publishes to npm, and a published version can never be reused. Only release when a maintainer asks for it.

From an up-to-date `master` with no uncommitted changes:

```sh
npm version patch   # or minor, major
git push --follow-tags
```

`npm version` updates `package.json` and `package-lock.json`, commits, and creates the tag. The workflow stops if the tag and `package.json` disagree. Pre-releases such as `1.0.0-beta.1` are published under the `next` dist-tag.

The new version can take a few minutes to appear on npm after the workflow finishes. Until then `npm view pomodoro-cli version` shows the old one; do not tag again.

Publishing uses [npm trusted publishing](https://docs.npmjs.com/trusted-publishers), so there is no npm token. The publisher on npmjs.com is tied to this repository and the file name `publish.yml`; renaming the workflow breaks publishing.
