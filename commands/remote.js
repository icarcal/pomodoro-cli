const { cleanText } = require('../helpers/bar');
const { request } = require('../helpers/remote');
const { formatTime } = require('../helpers/time');

const NOT_RUNNING = 'No timer is running.';

const timeLeft = ({ elapsed, total }) => total - Math.floor(elapsed);

/**
 * Renders the state as one line, such as "🍅 17:30 Work 2/4 email (paused)".
 */
const renderState = (state) => {
  const parts = [
    ['shortBreak', 'longBreak'].includes(state.type) ? '☕' : '🍅',
    formatTime(timeLeft(state)),
    state.label,
    state.task,
    state.paused && '(paused)',
    state.waiting && '(waiting)',
  ];
  return cleanText(parts.filter(Boolean).join(' '));
};

const fail = (message, { quiet = false } = {}) => {
  if (!quiet) {
    console.error(message);
  }
  process.exitCode = 1;
};

const showStatus = async ({ json = false } = {}) => {
  // Only people need the errors, not status bars or a shell prompt, which captures just stdout.
  const quiet = !process.stdout.isTTY || !process.stderr.isTTY;
  try {
    const state = await request('status');
    if (!state) {
      fail(NOT_RUNNING, { quiet });
      return;
    }
    console.log(json ? JSON.stringify({ ...state, left: timeLeft(state) }) : renderState(state));
  } catch (err) {
    fail(err.message, { quiet });
  }
};

const pauseTimer = async () => {
  try {
    const state = await request('pause');
    if (!state) {
      fail(NOT_RUNNING);
      return;
    }
    console.log(renderState(state));
  } catch (err) {
    fail(err.message);
  }
};

const skipTimer = async () => {
  try {
    const state = await request('skip');
    if (state === null) {
      fail(NOT_RUNNING);
      return;
    }
    // Without a state, the last timer was skipped.
    console.log(state ? renderState(state) : 'Skipped.');
  } catch (err) {
    fail(err.message);
  }
};

module.exports = { showStatus, pauseTimer, skipTimer };
