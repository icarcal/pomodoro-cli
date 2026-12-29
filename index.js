#!/usr/bin/env node
'use strict';

const process = require('process');
const path = require('path');
const notifier = require('node-notifier');
const progress = require('progress');
const colors = require('colors');
const { program } = require('commander');
const pomodoro = require('./models/pomodoro');
const createSound = require('./helpers/sound');
const { spawn } = require('child_process');
const { version } = require('./package.json');

const APP = {
  getPomodoroType: ({ shortbreak, longbreak, timer }) => {
    let timerTypeKey = 'default';
    const types = [
      {shortbreak},
      {longbreak},
      {timer}
    ];

    types.filter((type) => {
      const key = Object.keys(type)[0];

      if (type[key]) {
        timerTypeKey = key;
      }
    });

    return timerTypeKey;
  },
}

program
  .version(version)
  .usage('Pomodoro cli - a simple pomodoro for terminal')
  .option('-s, --shortbreak', 'Add short break timer')
  .option('-l, --longbreak', 'Add long break timer')
  .option('-t, --timer <time>', 'Add specific time in minutes', parseInt)
  .option('-p, --play-sound <filepath>', 'Play your own sound file when the timer expires, instead of the default sound')
  .option('--no-sound', 'Do not play any sound')
  .option('--player-binary <name>', 'System binary to use for playing sounds, default auto selects')
  .option('--start-command <filepath>', 'Execute a shell command ansynchronously at the start of the timer. WARNING: The command is passed directly to a shell with the same user permissions this program runs under -- use with caution!')
  .option('--end-command <filepath>', 'Execute a shell command ansynchronously at the end of the timer. WARNING: The command is passed directly to a shell with the same user permissions this program runs under -- use with caution!')
  .option('--interrupt-command <filepath>', 'Execute a shell command prior to exiting from a SIGINT signal. WARNING: The command is passed directly to a shell with the same user permissions this program runs under -- use with caution!')
  .option('-c, --progress-color <color>', 'Color of the progress bar, as a valid colors.js text color', 'red')
  .option('-a, --add-task <task>', 'Add a new task', 'task')
  .allowExcessArguments()
  .parse(process.argv);

const options = program.opts();

const init = () => {

  if (options.startCommand) {
    runCommand(options.startCommand);
  }

  const pomodoroType = APP.getPomodoroType(options);

  pomodoro.setConfig(pomodoroType, options.timer);

  var bar = new progress(':timerFrom [:bar] :timerTo'[options.progressColor], {
    complete: '=',
    incomplete: ' ',
    width: process.stdout.columns,
    total: pomodoro.totalSeconds(),
    timerTo: pomodoro.getTime('timerTo'),
    timerFrom: pomodoro.getTime('timerFrom'),
    callback: () => {
      // The process now outlives the timer while the notification is shown.
      clearInterval(interval);
      process.removeAllListeners('SIGINT');
      notify();
    }
  });

  if (options.interruptCommand) {
    process.on('SIGINT', function() {
      const callback = function(_code) {
        // 130 is the exit code for SIGINT.
        process.exit(130);
      }
      runCommand(options.interruptCommand, callback);
    });
  }

  const interval = setInterval(() => {
    tick(bar);
  },1000);
};

const tick = (bar) => {
  bar.tick(1, {
    timerFrom: pomodoro.getTime('timerFrom'),
    timerTo: pomodoro.getTime('timerTo')
  });

  pomodoro.tick();
};

const notify = () => {
  const playSound = createSound(options, pomodoro.getSound());

  const notified = new Promise((resolve) => {
    notifier.notify({
      title: 'Pomodoro Cli',
      message: pomodoro.getMessage(),
      icon: path.join(__dirname, 'images/pomodoro.png'),
      // Without a player, fall back to the notification's own sound.
      sound: options.sound && !playSound,
    }, (err) => {
      if (err) {
        console.error(`Could not show the notification: ${err.message || err}`);
      }
      resolve();
    });
  });
  const played = playSound && playSound();

  if (options.endCommand) {
    runCommand(options.endCommand);
  }

  // Exiting earlier would cut off the notification and the sound on Windows.
  Promise.all([notified, played]).then(() => process.exit(0));
};

const runCommand = (command, callback) => {
  const child = spawn(command, {
    stdio: 'ignore',
    shell: true,
    detached: true,
  });
  if (typeof callback === 'function') {
    child.on('close', (code) => {
      callback(code);
    });
  }
  child.on('error', function (err) {
    throw err;
  });
}

init();
