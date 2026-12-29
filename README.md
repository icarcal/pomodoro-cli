<div align="center">

<img src="images/pomodoro.png" alt="" width="120">

# pomodoro-cli

A simple [Pomodoro](https://en.wikipedia.org/wiki/Pomodoro_Technique) timer for your terminal.

[![npm version](https://img.shields.io/npm/v/pomodoro-cli)](https://www.npmjs.com/package/pomodoro-cli)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

</div>

```
$ pomodoro-cli
07:30 [===============                                   ] 25:00
```

- Progress bar in the terminal, in the color you choose
- Desktop notification when the time is up, on Windows, macOS and Linux
- Built-in sounds for work, breaks and custom timers, or your own sound file
- Runs your own commands when a timer starts, ends or is interrupted

## Install

Requires Node.js 22.22.2+, 24.15+ or 26+.

```sh
npm install -g pomodoro-cli
```

Or run it without installing:

```sh
npx pomodoro-cli
```

## Usage

| Command | Timer |
|---|---|
| `pomodoro-cli` | 25 minutes of work |
| `pomodoro-cli -s` | 5-minute short break |
| `pomodoro-cli -l` | 10-minute long break |
| `pomodoro-cli -t 45` | 45 minutes, or any whole number |

Press <kbd>Ctrl</kbd>+<kbd>C</kbd> to stop a timer early.

### Options

| Option | Description |
|---|---|
| `-s, --shortbreak` | Start a short break |
| `-l, --longbreak` | Start a long break |
| `-t, --timer <minutes>` | Set the time in minutes |
| `-a, --add-task <task>` | Show what you are working on, next to the bar and in the notification |
| `-c, --progress-color <color>` | Progress bar color, from the [colors.js text colors](https://github.com/Marak/colors.js#text-colors) (default: `red`) |
| `-p, --play-sound <filepath>` | Play your own sound file when the timer ends, instead of the built-in one |
| `--no-sound` | Do not play any sound |
| `--player-binary <name>` | Program that plays the sound (default: the first supported one found) |
| `--start-command <command>` | Run a shell command when the timer starts |
| `--end-command <command>` | Run a shell command when the timer ends |
| `--interrupt-command <command>` | Run a shell command when you press Ctrl+C, before exiting |
| `-V, --version` | Show the version |
| `-h, --help` | Show the help |

> [!WARNING]
> The three command options are passed directly to a shell, with your user's permissions. Only use commands you trust.

The commands can read these environment variables: `POMODORO_TYPE` (`work`, `shortBreak`, `longBreak` or `timer`), `POMODORO_MINUTES` and `POMODORO_TASK`.

### Examples

Work on a task:

```sh
pomodoro-cli -a "write report"
```

Take a short break with a green bar:

```sh
pomodoro-cli -s -c green
```

Use your own sound, with a specific player:

```sh
pomodoro-cli -p ~/sounds/bell.mp3 --player-binary mpg123
```

Keep a log of finished pomodoros:

```sh
pomodoro-cli --end-command "date >> ~/pomodoros.log"
```

## Troubleshooting

- **No notification on Linux:** install `notify-send`. It is in the `libnotify-bin` package on Debian and Ubuntu.
- **No notification on Windows or macOS:** check that notifications are allowed and that Do Not Disturb is off.
- **No sound on Linux:** install a player such as `aplay` (package `alsa-utils`) or `paplay` (package `pulseaudio-utils`).
- **Your own sound does not play:** install a player that supports its format, such as `mpg123` for MP3, and choose it with `--player-binary`.

## Contributing

Issues and pull requests are welcome.

```sh
git clone https://github.com/icarcal/pomodoro-cli.git
cd pomodoro-cli
npm install
npm test
node index.js -t 1
```

`npm run commit` helps you write the commit message. [AGENTS.md](AGENTS.md) describes the code, the checks to run and how to release.

## License

[MIT](LICENSE)
