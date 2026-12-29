<div align="center">

<img src="images/pomodoro.png" alt="" width="120">

# pomodoro-cli

A simple [Pomodoro](https://en.wikipedia.org/wiki/Pomodoro_Technique) timer for your terminal.

[![npm version](https://img.shields.io/npm/v/pomodoro-cli)](https://www.npmjs.com/package/pomodoro-cli)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

</div>

```
$ pomodoro-cli --cycle
space: pause   s: skip   +: 5 more minutes   q: quit
Work 1/4  07:30 [=========                     ] 25:00  17:30 left, ends 14:32
```

- Full pomodoro cycles: work, short breaks, and a long break after every 4 rounds
- Progress bar with the time left, which also shows in the title of the terminal tab
- Pause, extend, skip and quit with one key
- Themes, custom bar characters and a big clock that fills the terminal
- An idea for each break, such as stretching or drinking water
- Stats of your finished pomodoros, with a daily goal, a calendar of your year and CSV export
- A task list with estimates
- Shows and controls the running timer from any terminal, tmux or your shell prompt
- Your own defaults in a settings file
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
| `pomodoro-cli --cycle` | Work and breaks, one after the other, until you quit |
| `pomodoro-cli stats` | Show your finished pomodoros |
| `pomodoro-cli task` | Show your task list |
| `pomodoro-cli status` | Show the running timer |
| `pomodoro-cli pause` | Pause or resume the running timer |
| `pomodoro-cli skip` | Skip the running timer |

### Keys

| Key | Action |
|---|---|
| <kbd>space</kbd> | Pause or resume |
| <kbd>+</kbd> | Add 5 minutes |
| <kbd>s</kbd> | Skip to the end of this timer, without a notification |
| <kbd>q</kbd> or <kbd>Ctrl</kbd>+<kbd>C</kbd> | Quit |

### Options

| Option | Description |
|---|---|
| `-s, --shortbreak` | Start a short break |
| `-l, --longbreak` | Start a long break |
| `-t, --timer <minutes>` | Set the time in minutes |
| `--cycle` | Alternate work and breaks until you quit; `-t` sets the work time |
| `--rounds <number>` | Work sessions before a long break, with `--cycle` (default: 4) |
| `-a, --add-task <task>` | Show what you are working on, next to the bar and in the notification |
| `--task <id>` | Work on a task from your [list](#tasks) |
| `--confirm` | Wait for a key before each new timer, with `--cycle` |
| `--theme <name>` | Color and bar in one: `classic`, `tomato`, `blocks`, `forest`, `ocean` or `rainbow` |
| `--big` | Fill the terminal with a big clock |
| `-c, --progress-color <color>` | Color of the timer, or two for the filled and empty parts, such as `green,gray`, from the [colors.js text colors](https://github.com/Marak/colors.js#text-colors) (default: `red`) |
| `-b, --bar <characters>` | Progress bar characters: filled and empty, with an optional tip between them (default: `"= "`) |
| `-p, --play-sound <filepath>` | Play your own sound file when the timer ends, instead of the built-in one |
| `--no-sound` | Do not play any sound |
| `--player-binary <name>` | Program that plays the sound (default: the first supported one found) |
| `--start-command <command>` | Run a shell command when a timer starts; with `--cycle`, that is every work session and break |
| `--end-command <command>` | Run a shell command when a timer ends or is skipped |
| `--interrupt-command <command>` | Run a shell command when you quit before the end |
| `-V, --version` | Show the version |
| `-h, --help` | Show the help |

> [!WARNING]
> The three command options are passed directly to a shell, with your user's permissions. Only use commands you trust.

The commands can read these environment variables: `POMODORO_TYPE` (`work`, `shortBreak`, `longBreak` or `timer`), `POMODORO_MINUTES` and `POMODORO_TASK`.

### Examples

Work in 50-minute sessions, with a long break after every 2:

```sh
pomodoro-cli --cycle -t 50 --rounds 2
```

Work on a task:

```sh
pomodoro-cli -a "write report"
```

Take a short break with a green bar:

```sh
pomodoro-cli -s -c green
```

Change the characters of the bar:

```sh
pomodoro-cli --bar "#-"    # [########------------]
pomodoro-cli --bar "=>-"   # [=======>------------]
pomodoro-cli --bar "█░"    # [████████░░░░░░░░░░░░]
pomodoro-cli --bar "🍅·"   # [🍅🍅🍅🍅············]
```

One color applies to the whole line. With two, the second is for the empty part of the bar. Emoji keep their own colors.

Fill the screen with a big clock:

```sh
pomodoro-cli --cycle --big --theme blocks
```

```
                      Work 1/4  write report

                  ██    ██████      ██████  ██████
                ████        ██  ██      ██  ██  ██
                  ██        ██      ██████  ██  ██
                  ██        ██  ██      ██  ██  ██
                ██████      ██      ██████  ██████

07:30 [███████████░░░░░░░░░░░░░░░░░░░] 25:00  17:30 left, ends 14:32
```

Use your own sound, with a specific player:

```sh
pomodoro-cli -p ~/sounds/bell.mp3 --player-binary mpg123
```

More ideas, such as setting your Slack status or pausing music, are in [Integrations](docs/integrations.md).

## Settings file

Put your own defaults in `.pomodororc.json` in your home folder. Every setting is optional, and command-line options win over the file.

```json
{
  "work": 50,
  "shortBreak": 10,
  "longBreak": 20,
  "rounds": 3,
  "color": "green",
  "bar": "█░",
  "sound": "~/sounds/bell.mp3"
}
```

| Setting | Value |
|---|---|
| `work`, `shortBreak`, `longBreak` | Minutes |
| `rounds` | Work sessions before a long break, with `--cycle` |
| `confirm` | `true` to wait for a key before each new timer, with `--cycle`; `--no-confirm` turns it off once |
| `goal` | Pomodoros you want to finish per day, shown next to the bar and in the stats; needs the history |
| `theme` | Color and bar in one, like `--theme`; `color` and `bar` win over it |
| `big` | `true` for the big clock; `--no-big` turns it off once |
| `color` | Progress bar color, or two such as `"green,gray"` |
| `bar` | Progress bar characters, like `--bar` |
| `sound` | `false` for no sound, or the path to your own sound file |
| `playerBinary` | Program that plays the sound |
| `startCommand`, `endCommand`, `interruptCommand` | Shell commands, like the options with the same names |
| `breakIdeas` | `false` for no break ideas, or your own list such as `["stretch", "drink water"]` |
| `history` | `false` to stop saving finished pomodoros |

## Stats

```
$ pomodoro-cli stats
Today      3 pomodoros   1h 15m
This week  12 pomodoros  5h
Total      80 pomodoros  33h 20m
Streak     4 days

This week by task
  write report  5  2h 5m
  email         1  25m
```

A chart of the last 7 days follows. There are two other views:

```sh
pomodoro-cli stats --year               # calendar of the last year
pomodoro-cli stats --csv > history.csv  # every session, for a spreadsheet
```

Every work session or `-t` timer that reaches the end counts; breaks and skipped timers do not. The data stays on your computer, in `.pomodoro-history.jsonl` in your home folder. Delete that file to start over.

## Tasks

```
$ pomodoro-cli task add write report --estimate 4
Added 1: write report
$ pomodoro-cli --cycle --task 1
$ pomodoro-cli task
1  write report  2/4

Start one with: pomodoro-cli --task <id>
```

| Command | Description |
|---|---|
| `task add <name>` | Add a task; `-e, --estimate <number>` sets the pomodoros you expect |
| `task list` | Show unfinished tasks and the pomodoros spent on them; `--all` includes finished ones |
| `task done <id>` | Mark a task as finished |
| `task remove <id>` | Delete a task; its history stays |

The list is in `.pomodoro-tasks.json` in your home folder. To work on something without adding it, use `-a "write report"`.

## From another terminal

`status`, `pause` and `skip` work from any terminal of the same user:

```
$ pomodoro-cli status
🍅 17:30 Work 2/4 write report
```

`status --json` prints every detail, for scripts. When no timer runs, `status` prints nothing in a status bar and exits with code 1. See [Integrations](docs/integrations.md#show-the-timer-in-tmux) for tmux and shell prompts.

With several timers running, these commands reach only one of them. When it ends, another takes over within a few seconds. While a cycle waits for you with `--confirm`, `pause` starts the next timer, like the space key.

## Troubleshooting

- **No notification on Linux:** install `notify-send`. It is in the `libnotify-bin` package on Debian and Ubuntu.
- **No notification on Windows or macOS:** check that notifications are allowed and that Do Not Disturb is off.
- **No sound on Linux:** install a player such as `aplay` (package `alsa-utils`) or `paplay` (package `pulseaudio-utils`).
- **Your own sound does not play:** on Linux, install a player that supports its format, such as `mpg123` for MP3, and choose it with `--player-binary`.
- **Your own sound stops early on Windows:** only the first 30 seconds are played.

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
