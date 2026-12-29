#!/usr/bin/env node
'use strict';

const { program } = require('commander');
const { choosePomodoro } = require('./models/pomodoro');
const Timer = require('./models/timer');
const { parseColor, renderBar } = require('./helpers/bar');
const { parseMinutes } = require('./helpers/time');
const notify = require('./helpers/notification');
const runCommand = require('./helpers/command');
const { version } = require('./package.json');

const SHELL_WARNING = 'WARNING: it runs in a shell with your permissions, use with caution!';

program
  .name('pomodoro-cli')
  .description('A simple pomodoro timer for the terminal')
  .version(version)
  .option('-s, --shortbreak', 'Start a short break')
  .option('-l, --longbreak', 'Start a long break')
  .option('-t, --timer <minutes>', 'Set the time in minutes', parseMinutes)
  .option('-a, --add-task <task>', 'Show what you are working on')
  .option('-c, --progress-color <color>', 'Color of the progress bar', parseColor, 'red')
  .option('-p, --play-sound <filepath>', 'Play your own sound file at the end, instead of the built-in one')
  .option('--no-sound', 'Do not play any sound')
  .option('--player-binary <name>', 'Program that plays the sound (default: the first one found)')
  .option('--start-command <command>', `Run a command when the timer starts. ${SHELL_WARNING}`)
  .option('--end-command <command>', `Run a command when the timer ends. ${SHELL_WARNING}`)
  .option('--interrupt-command <command>', `Run a command when you press Ctrl+C. ${SHELL_WARNING}`)
  .allowExcessArguments()
  .parse(process.argv);

const options = program.opts();
const screen = process.stderr;

const run = (pomodoro) => {
  const details = { type: pomodoro.type, minutes: pomodoro.minutes, task: options.addTask };
  const timer = new Timer(pomodoro.minutes * 60);

  const draw = () => {
    if (screen.isTTY) {
      const line = renderBar({
        elapsed: timer.elapsed,
        total: timer.total,
        task: options.addTask,
        color: options.progressColor,
        // Writing in the last column makes some terminals wrap.
        width: (screen.columns || 80) - 1,
      });
      screen.write(`\r${line}\x1b[K`);
    }
  };
  const stop = () => {
    clearInterval(interval);
    // From here on, Ctrl+C exits right away.
    process.removeListener('SIGINT', interrupt);
    if (screen.isTTY) {
      screen.write('\n');
    }
  };
  const interrupt = async () => {
    stop();
    if (options.interruptCommand) {
      await runCommand(options.interruptCommand, details);
    }
    // 130 is the exit code for SIGINT.
    process.exit(130);
  };
  const finish = async () => {
    stop();
    if (options.endCommand) {
      runCommand(options.endCommand, details);
    }
    await notify(pomodoro, options);
    process.exit(0);
  };

  if (options.startCommand) {
    runCommand(options.startCommand, details);
  }
  process.on('SIGINT', interrupt);

  const interval = setInterval(() => {
    draw();
    if (timer.done) {
      finish();
    }
  }, 250);
  draw();
};

run(choosePomodoro(options));
