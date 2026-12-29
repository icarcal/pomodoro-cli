const { stripVTControlCharacters } = require('util');
const { cleanText, colorize, renderBar, splitColors, textWidth, truncate } = require('./bar');
const { formatTime } = require('./time');

const GLYPHS = {
  0: ['###', '# #', '# #', '# #', '###'],
  1: [' # ', '## ', ' # ', ' # ', '###'],
  2: ['###', '  #', '###', '#  ', '###'],
  3: ['###', '  #', '###', '  #', '###'],
  4: ['# #', '# #', '###', '  #', '  #'],
  5: ['###', '#  ', '###', '  #', '###'],
  6: ['###', '#  ', '###', '# #', '###'],
  7: ['###', '  #', '  #', '  #', '  #'],
  8: ['###', '# #', '###', '# #', '###'],
  9: ['###', '# #', '###', '  #', '###'],
  ':': [' ', '#', ' ', '#', ' '],
};
const ROWS = [0, 1, 2, 3, 4];
const MAX_BAR_WIDTH = 80;

// A terminal cell is about twice as tall as it is wide, so each dot takes two columns.
const drawDigits = (text) => ROWS.map((row) => [...text]
  .map((char) => GLYPHS[char][row].replaceAll(' ', '  ').replaceAll('#', '██'))
  .join('  '));

/**
 * Renders the time left in large digits, centered, with the names above, and the bar and an optional note below.
 * Returns an array of lines, or null when it does not fit in the terminal.
 */
const renderBigClock = ({ label, task, note, width, height, ...timer }) => {
  const [mainColor] = splitColors(timer.color);
  const digits = drawDigits(formatTime(timer.total - Math.floor(timer.elapsed)));
  const title = truncate([label, task && cleanText(task)].filter(Boolean).join('  '), width);
  const bar = renderBar({ ...timer, width: Math.min(width, MAX_BAR_WIDTH) });

  const lines = [
    ...(title ? [colorize(title, mainColor), ''] : []),
    ...digits.map((line) => colorize(line, mainColor)),
    '',
    bar,
    ...(note ? ['', truncate(cleanText(note), width)] : []),
  ];
  const widths = lines.map((line) => textWidth(stripVTControlCharacters(line)));

  if (lines.length > height || Math.max(...widths) > width) {
    return null;
  }
  const top = Math.floor((height - lines.length) / 2);
  return [
    ...Array(top).fill(''),
    ...lines.map((line, i) => (line ? ' '.repeat(Math.floor((width - widths[i]) / 2)) + line : line)),
  ];
};

module.exports = { renderBigClock };
