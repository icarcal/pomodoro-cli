const { spawn } = require('child_process');

/**
 * Runs the user's command in a shell, with details about the timer in its environment.
 * The promise resolves when the command ends. The command keeps running if the app exits first.
 */
const runCommand = (command, { type, minutes, task }) => new Promise((resolve) => {
  const child = spawn(command, {
    stdio: 'ignore',
    shell: true,
    detached: true,
    windowsHide: true,
    env: Object.assign({}, process.env, {
      POMODORO_TYPE: type,
      POMODORO_MINUTES: String(minutes),
      POMODORO_TASK: task || '',
    }),
  });
  child.on('error', (err) => {
    console.error(`Could not run "${command}": ${err.message}`);
    resolve();
  });
  child.on('close', resolve);
});

module.exports = runCommand;
