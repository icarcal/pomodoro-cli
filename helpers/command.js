const { spawn } = require('child_process');
const { withTimeLimit } = require('./time');
const screen = require('./screen');

const isWindows = process.platform === 'win32';
const running = new Set();

/**
 * Runs the user's command in a shell, with details about the timer in its environment.
 * The promise resolves when the command ends.
 */
const runCommand = (command, { type, minutes, task }) => {
  const ended = new Promise((resolve) => {
    const child = spawn(command, {
      stdio: 'ignore',
      shell: true,
      // Keeps the command alive after the app exits, but on Windows it would open a console window.
      detached: !isWindows,
      windowsHide: true,
      env: Object.assign({}, process.env, {
        POMODORO_TYPE: type,
        POMODORO_MINUTES: String(minutes),
        POMODORO_TASK: task || '',
      }),
    });
    child.on('error', (err) => {
      screen.error(`Could not run "${command}": ${err.message}`);
      resolve();
    });
    child.on('close', resolve);
  });

  running.add(ended);
  ended.then(() => running.delete(ended));
  return ended;
};

/**
 * On Windows commands stop when the app exits, so give them some time to end.
 */
const waitForCommands = () => (isWindows ? withTimeLimit(Promise.all(running), 10) : Promise.resolve());

module.exports = { runCommand, waitForCommands };
