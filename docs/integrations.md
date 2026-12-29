# Integrations

`--start-command`, `--end-command` and `--interrupt-command` run any shell command. To use one every time, put it in your [settings file](../README.md#settings-file) as `startCommand`, `endCommand` or `interruptCommand`.

Each command can read these environment variables:

| Variable | Value |
|---|---|
| `POMODORO_TYPE` | `work`, `shortBreak`, `longBreak` or `timer` |
| `POMODORO_MINUTES` | Length of the timer |
| `POMODORO_TASK` | The task from `--add-task`, or empty |

With `--cycle`, the start and end commands run for every work session and break, so check `POMODORO_TYPE` when they should differ.

## Show the timer in tmux

In `~/.tmux.conf`:

```
set -g status-interval 5
set -g status-right '#(pomodoro-cli status)'
```

The same command works in a shell prompt or an editor's status bar. It starts Node each time, so refresh every few seconds, not on every key press. tmux replaces its own formats, such as `#[fg=red]`, when a task name contains them.

## Pause music during breaks

Linux, with [playerctl](https://github.com/altdesktop/playerctl). Save as `~/bin/pomodoro-music` and run `chmod +x ~/bin/pomodoro-music`:

```sh
#!/bin/sh
case "$POMODORO_TYPE" in
  *Break) playerctl pause ;;
  *) playerctl play ;;
esac
```

macOS, with Spotify (or replace it with `Music`):

```sh
#!/bin/sh
case "$POMODORO_TYPE" in
  *Break) action=pause ;;
  *) action=play ;;
esac
osascript -e "if application \"Spotify\" is running then tell application \"Spotify\" to $action"
```

```json
{ "startCommand": "~/bin/pomodoro-music" }
```

## Set your Slack status

Create a Slack app with the `users.profile:write` user scope, install it, and put its user token in the `SLACK_TOKEN` environment variable. Do not write the token in the script.

Save as `~/bin/pomodoro-slack` and make it executable. The status clears itself when the timer should end:

```sh
#!/bin/sh
case "$POMODORO_TYPE" in
  *Break) exit ;;
esac
expires=$(( $(date +%s) + POMODORO_MINUTES * 60 ))
curl -s https://slack.com/api/users.profile.set \
  -H "Authorization: Bearer $SLACK_TOKEN" \
  -H "Content-Type: application/json; charset=utf-8" \
  -d "{\"profile\": {\"status_text\": \"Focusing\", \"status_emoji\": \":tomato:\", \"status_expiration\": $expires}}"
```

```json
{ "startCommand": "~/bin/pomodoro-slack" }
```

## Call a webhook

For Home Assistant, IFTTT and similar tools:

```sh
pomodoro-cli --cycle --start-command 'curl -s -X POST "https://example.com/webhook?type=$POMODORO_TYPE"'
```
