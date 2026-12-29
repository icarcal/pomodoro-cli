const path = require('path');
const notifier = require('node-notifier');
const createSound = require('./sound');
const screen = require('./screen');

/**
 * Shows the notification and plays the sound. The promise resolves when both have finished:
 * exiting earlier would cut them off on Windows.
 */
const notify = (pomodoro, options) => {
  const playSound = createSound(options, pomodoro.sound);

  const notified = new Promise((resolve) => {
    notifier.notify({
      title: options.addTask ? `Pomodoro Cli: ${options.addTask}` : 'Pomodoro Cli',
      message: pomodoro.message,
      icon: path.join(__dirname, '../images/pomodoro.png'),
      // Without a player, fall back to the notification's own sound.
      sound: options.sound && !playSound,
    }, (err) => {
      if (err) {
        screen.error(`Could not show the notification: ${err.message || err}`);
      }
      resolve();
    });
  });

  return Promise.all([notified, playSound && playSound()]);
};

module.exports = notify;
