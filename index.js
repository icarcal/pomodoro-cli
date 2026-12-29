#!/usr/bin/env node
'use strict';

const { program, Option } = require('commander');
const createCycle = require('./models/cycle');
const { choosePomodoro } = require('./models/pomodoro');
const Timer = require('./models/timer');
const { parseColor } = require('./helpers/bar');
const listenForKeys = require('./helpers/keys');
const screen = require('./helpers/screen');
const { parseWholeNumber } = require('./helpers/time');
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
  .option('-t, --timer <minutes>', 'Set the time in minutes', parseWholeNumber)
  .addOption(new Option('--cycle', 'Alternate work and breaks until you quit; -t sets the work time')
    .conflicts(['shortbreak', 'longbreak']))
  .option('--rounds <number>', 'Work sessions before a long break, with --cycle', parseWholeNumber, 4)
  .option('-a, --add-task <task>', 'Show what you are working on')
  .option('-c, --progress-color <color>', 'Color of the progress bar', parseColor, 'red')
  .option('-p, --play-sound <filepath>', 'Play your own sound file at the end, instead of the built-in one')
  .option('--no-sound', 'Do not play any sound')
  .option('--player-binary <name>', 'Program that plays the sound (default: the first one found)')
  .option('--start-command <command>', `Run a command when the timer starts. ${SHELL_WARNING}`)
  .option('--end-command <command>', `Run a command when the timer ends. ${SHELL_WARNING}`)
  .option('--interrupt-command <command>', `Run a command when you quit before the end. ${SHELL_WARNING}`)
  .allowExcessArguments()
  .parse(process.argv);

const options = program.opts();

const sessions = options.cycle
  ? createCycle({ rounds: options.rounds, workMinutes: options.timer })
  : [choosePomodoro(options)];

let current;

const commandDetails = ({ type, minutes }) => ({ type, minutes, task: options.addTask });

/**
 * Runs one timer. The promise resolves to true when time is up, or false when it is skipped.
 */
const run = (pomodoro) => new Promise((resolve) => {
  const timer = new Timer(pomodoro.minutes * 60);
  const view = {
    label: options.cycle && pomodoro.label,
    task: options.addTask,
    color: options.progressColor,
  };
  const draw = () => screen.draw(timer, view);
  const stop = () => {
    clearInterval(interval);
    screen.endLine();
  };
  const end = (finished) => {
    stop();
    resolve(finished);
  };
  const interval = setInterval(() => {
    draw();
    if (timer.done) {
      end(true);
    }
  }, 250);

  current = {
    pomodoro,
    stop,
    skip: () => end(false),
    togglePause: () => {
      timer.togglePause();
      draw();
    },
  };
  draw();
});

const quit = async (exitCode) => {
  stopListening();
  current.stop();
  if (options.interruptCommand) {
    await runCommand(options.interruptCommand, commandDetails(current.pomodoro));
  }
  process.exit(exitCode);
};

// 130 is the exit code for SIGINT.
const onInterrupt = () => quit(130);
process.on('SIGINT', onInterrupt);

const stopKeys = listenForKeys({
  ' ': () => current.togglePause(),
  s: () => current.skip(),
  q: () => quit(0),
});

// From here on, Ctrl+C exits right away.
const stopListening = () => {
  process.removeListener('SIGINT', onInterrupt);
  if (stopKeys) {
    stopKeys();
  }
};

const main = async () => {
  let notified;

  if (stopKeys) {
    screen.print('space: pause   s: skip   q: quit');
  }
  for (const pomodoro of sessions) {
    if (options.startCommand) {
      runCommand(options.startCommand, commandDetails(pomodoro));
    }
    const finished = await run(pomodoro);

    if (options.endCommand) {
      runCommand(options.endCommand, commandDetails(pomodoro));
    }
    if (finished) {
      // Not awaited here, so that in a cycle the next timer starts right away.
      notified = notify(pomodoro, options);
    }
  }
  stopListening();
  await notified;
  process.exit(0);
};

main();
