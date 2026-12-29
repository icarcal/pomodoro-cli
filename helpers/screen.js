const { cleanText, renderBar } = require('./bar');
const { renderBigClock } = require('./bigClock');
const { formatTime } = require('./time');

const stream = process.stderr;
const hasTitle = !['dumb', 'linux'].includes(process.env.TERM);
const canDrawBig = process.env.TERM !== 'dumb';

// The big clock uses the alternate screen, so that leaving it brings back what was there before.
const ENTER_BIG = '\x1b[?1049h\x1b[?25l';
const LEAVE_BIG = '\x1b[?25h\x1b[?1049l';

let isBig = false;
let isSuspended = false;
let lastLine;
let restoresOnExit = false;
// Shown on the normal screen later, because the big clock paints over everything.
let errors = [];

const setTitle = (title) => {
  if (hasTitle) {
    stream.write(`\x1b]0;${title}\x07`);
  }
};

const leaveBig = () => {
  if (isBig) {
    isBig = false;
    stream.write(LEAVE_BIG);
    errors.forEach((text) => console.error(text));
    errors = [];
  }
};

const restoreOnExit = () => {
  if (restoresOnExit) {
    return;
  }
  restoresOnExit = true;
  process.on('exit', leaveBig);
  // These end the app without an "exit" event.
  if (process.platform === 'win32') {
    process.once('SIGBREAK', () => process.exit(149));
  } else {
    ['SIGTERM', 'SIGHUP'].forEach((signal) => process.once(signal, () => {
      leaveBig();
      // Node only does this itself while nobody listens to the signal.
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(false);
      }
      process.kill(process.pid, signal);
    }));
  }
};

const enterBig = () => {
  if (!isBig) {
    restoreOnExit();
    isBig = true;
    stream.write(ENTER_BIG);
  }
};

const drawBig = (details, note) => {
  lastLine = renderBar(details);
  if (isSuspended) {
    return;
  }
  const lines = renderBigClock({ ...details, note: errors.at(-1) || note, height: stream.rows || 24 }) || [lastLine];

  enterBig();
  // Painting over the old lines, instead of clearing the screen first, avoids flicker.
  stream.write(`\x1b[H${lines.map((line) => `${line}\x1b[K`).join('\r\n')}\x1b[J`);
};

/**
 * Draws the timer on the current line, or on the whole screen when `big` is set,
 * and the time left in the title of the terminal tab.
 * Does nothing when the output is not a terminal.
 */
const draw = (timer, { label, task, color, bar, big, note }) => {
  if (!stream.isTTY) {
    return;
  }
  const details = {
    elapsed: timer.elapsed,
    total: timer.total,
    paused: timer.paused,
    endsAt: timer.endsAt,
    label,
    task,
    color,
    bar,
    // Writing in the last column makes some terminals wrap.
    width: (stream.columns || 80) - 1,
  };
  const left = formatTime(timer.total - Math.floor(timer.elapsed));

  if (big && canDrawBig) {
    drawBig(details, note);
  } else {
    stream.write(`\r${renderBar(details)}\x1b[K`);
  }
  setTitle(`${timer.paused ? 'Paused ' : ''}${left} ${cleanText(task || label || 'Pomodoro')}`);
};

/**
 * Ends the current timer. After the big clock, its last state stays on the normal screen as one line.
 * With `keepBig` the big clock stays open for the next timer, without flicker.
 */
const endLine = ({ keepBig = false } = {}) => {
  if (!stream.isTTY || (keepBig && isBig)) {
    return;
  }
  leaveBig();
  if (lastLine) {
    stream.write(`\r${lastLine}\x1b[K`);
    lastLine = undefined;
  }
  stream.write('\n');
  setTitle('');
};

/**
 * Gives the normal screen back while the app is suspended. The big clock stays away until `resume`.
 */
const suspend = () => {
  isSuspended = true;
  leaveBig();
};

/**
 * Lets the next `draw` open the big clock again.
 */
const resume = () => {
  isSuspended = false;
};

/**
 * Prints a line above the timer. The big clock would paint over it, so there use `note` instead.
 */
const print = (text) => {
  if (stream.isTTY && !isBig) {
    stream.write(`${text}\n`);
  }
};

/**
 * Reports a problem without losing it behind the big clock.
 */
const error = (text) => {
  if (isBig) {
    errors.push(text);
  } else {
    console.error(text);
  }
};

module.exports = { draw, endLine, suspend, resume, print, error };
