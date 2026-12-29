const { execFileSync } = require('child_process');

const CTRL_C = '\x03';
const CTRL_Z = '\x1a';

// Changing the terminal from a background job (`pomodoro-cli &`) would suspend the app.
const isForeground = () => {
  if (process.platform === 'win32') {
    return true;
  }
  try {
    const state = execFileSync('ps', ['-o', 'stat=', '-p', String(process.pid)], { stdio: ['ignore', 'pipe', 'ignore'] });
    return state.includes('+');
  } catch {
    return true;
  }
};

/**
 * Calls the handler of each key as it is pressed: { ' ': pause, s: skip, ... }.
 * Returns a function that stops listening, or null when there is no keyboard to listen to.
 */
const listenForKeys = (handlers) => {
  const { stdin } = process;

  if (!stdin.isTTY || !process.stderr.isTTY || !isForeground()) {
    return null;
  }

  // The terminal no longer turns Ctrl+C and Ctrl+Z into signals, so do it here.
  const signals = {
    [CTRL_C]: () => process.emit('SIGINT'),
    [CTRL_Z]: () => {
      if (process.platform !== 'win32') {
        stdin.setRawMode(false);
        process.kill(process.pid, 'SIGTSTP');
      }
    },
  };
  let listening = true;
  const onData = (data) => {
    for (const key of data.toString().toLowerCase()) {
      const handler = signals[key] || (Object.hasOwn(handlers, key) && handlers[key]);
      if (listening && handler) {
        handler();
      }
    }
  };
  const onContinue = () => {
    if (isForeground()) {
      stdin.setRawMode(true);
    }
  };

  stdin.setRawMode(true);
  stdin.on('data', onData);
  process.on('SIGCONT', onContinue);

  return () => {
    listening = false;
    process.removeListener('SIGCONT', onContinue);
    stdin.removeListener('data', onData);
    stdin.setRawMode(false);
    stdin.pause();
  };
};

module.exports = listenForKeys;
