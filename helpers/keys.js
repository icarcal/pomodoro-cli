const { execFileSync } = require('child_process');
const readline = require('readline');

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
 * Calls the handler of each key as it is pressed: { space: pause, s: skip, ... }.
 * `onSuspend` runs before Ctrl+Z suspends the app, and `onResume` when it is back.
 * Returns a function that stops listening, or null when there is no keyboard to listen to.
 */
const listenForKeys = (handlers, { onSuspend, onResume }) => {
  const { stdin } = process;

  if (!stdin.isTTY || !process.stderr.isTTY || !isForeground()) {
    return null;
  }

  const listen = () => {
    stdin.setRawMode(true);
    stdin.resume();
  };
  const release = () => {
    stdin.setRawMode(false);
    // Reading the terminal from the background would stop the app.
    stdin.pause();
  };
  // The terminal no longer turns Ctrl+C and Ctrl+Z into signals, so do it here.
  const signals = {
    c: () => process.emit('SIGINT'),
    z: () => {
      if (process.platform !== 'win32') {
        onSuspend();
        release();
        // 0 is the whole process group, which includes a parent such as npx.
        process.kill(0, 'SIGTSTP');
      }
    },
  };
  let listening = true;
  const onKey = (text, { name = text, ctrl, meta }) => {
    const keys = ctrl ? signals : handlers;
    if (meta || !Object.hasOwn(keys, name)) {
      return;
    }
    // Keys can arrive together. One at a time, so that after a skip the next timer has started.
    setImmediate(() => {
      if (listening) {
        keys[name]();
      }
    });
  };
  const onContinue = () => {
    if (isForeground()) {
      onResume();
      listen();
    }
  };

  readline.emitKeypressEvents(stdin);
  stdin.on('keypress', onKey);
  process.on('SIGCONT', onContinue);
  listen();

  return () => {
    listening = false;
    process.removeListener('SIGCONT', onContinue);
    stdin.removeListener('keypress', onKey);
    release();
  };
};

module.exports = { isForeground, listenForKeys };
