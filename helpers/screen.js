const { cleanText, renderBar } = require('./bar');
const { formatTime } = require('./time');

const stream = process.stderr;
const hasTitle = !['dumb', 'linux'].includes(process.env.TERM);

const setTitle = (title) => {
  if (hasTitle) {
    stream.write(`\x1b]0;${title}\x07`);
  }
};

/**
 * Draws the timer on the current line, and the time left in the title of the terminal tab.
 * Does nothing when the output is not a terminal.
 */
const draw = (timer, { label, task, color, bar }) => {
  if (!stream.isTTY) {
    return;
  }
  const line = renderBar({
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
  });
  const left = formatTime(timer.total - Math.floor(timer.elapsed));

  stream.write(`\r${line}\x1b[K`);
  setTitle(`${timer.paused ? 'Paused ' : ''}${left} ${cleanText(task || label || 'Pomodoro')}`);
};

const endLine = () => {
  if (stream.isTTY) {
    stream.write('\n');
    setTitle('');
  }
};

const print = (text) => {
  if (stream.isTTY) {
    stream.write(`${text}\n`);
  }
};

module.exports = { draw, endLine, print };
