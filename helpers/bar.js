const { stripVTControlCharacters } = require('util');
const colors = require('colors/safe');
const { InvalidArgumentError } = require('commander');
const { formatTime } = require('./time');

const isColorName = (name) => Object.hasOwn(colors.styles, name) || Object.hasOwn(colors.maps, name);
const splitColors = (color) => color.split(/\s*,\s*/);

/**
 * Accepts one color, or two for the filled and the empty part, such as "green,gray".
 */
const isColor = (color) => {
  const names = splitColors(color);
  return names.length <= 2 && names.every(isColorName);
};

const parseColor = (color) => {
  if (!isColor(color)) {
    throw new InvalidArgumentError('Try red, green, yellow, blue, magenta, cyan, white or rainbow, or two of them, such as "green,gray".');
  }
  return color;
};

const segmenter = new Intl.Segmenter();
// Characters as people see them: an emoji can be made of several code points.
const splitCharacters = (text) => [...segmenter.segment(text)].map(({ segment }) => segment);

// Emoji and East Asian characters take two columns.
const isWide = (char) => /[\p{Emoji_Presentation}\ufe0f\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/u.test(char);
const textWidth = (text) => splitCharacters(text).reduce((sum, char) => sum + (isWide(char) ? 2 : 1), 0);

const colorize = (text, name) => {
  if (Object.hasOwn(colors.maps, name)) {
    // Rainbow and similar color each character. The library would cut emoji in half.
    return splitCharacters(text).map(colors.maps[name]).join('');
  }
  return colors[name](text);
};

const isBar = (text) => {
  const characters = splitCharacters(text);
  // Control, invisible and combining characters would break the line.
  return [2, 3].includes(characters.length) && !characters.some((char) => /^[\p{C}\p{M}\p{Zl}\p{Zp}]/u.test(char));
};

const parseBar = (text) => {
  if (!isBar(text)) {
    throw new InvalidArgumentError('Use 2 characters, filled and empty, such as "#-", or 3 with a tip, such as "=>-".');
  }
  return text;
};

const truncate = (text, width) => {
  if (textWidth(text) <= width) {
    return text;
  }
  let result = '';
  for (const char of splitCharacters(text)) {
    if (textWidth(result + char) > width - 1) {
      break;
    }
    result += char;
  }
  return `${result}…`;
};

const cleanText = (text) => stripVTControlCharacters(text).replace(/\p{Cc}+/gu, ' ').trim();

/**
 * Returns the filled and the empty part of the bar, exactly `space` columns together.
 * Spaces fill the gap when a wide character does not fit.
 */
const drawBar = (characters, space, progress) => {
  const parts = splitCharacters(characters);
  const [filled, empty] = [parts[0], parts.at(-1)];
  const tip = parts.length === 3 ? parts[1] : '';
  const repeat = (char, columns) => char.repeat(Math.max(0, Math.floor(columns / textWidth(char))));

  const columns = Math.floor(space * progress);
  const showTip = tip && progress < 1 && columns >= textWidth(tip);
  const done = showTip ? repeat(filled, columns - textWidth(tip)) + tip : repeat(filled, columns);
  const left = repeat(empty, space - textWidth(done));

  return [done, ' '.repeat(space - textWidth(done) - textWidth(left)) + left];
};

const renderStatus = ({ elapsed, total, paused, endsAt }) => {
  if (paused) {
    return '  paused';
  }
  const time = endsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `  ${formatTime(total - Math.floor(elapsed))} left, ends ${time}`;
};

/**
 * Renders one line, at most `width` columns, such as
 * "Work 1/4  write report  07:30 [====      ] 25:00  17:30 left, ends 14:32".
 */
const renderBar = ({ elapsed, total, paused, endsAt, label, task, color, bar, width }) => {
  const names = [label, task && truncate(cleanText(task), Math.floor(width / 4))].filter(Boolean);
  const start = `${names.map((name) => `${name}  `).join('')}${formatTime(elapsed)} [`;
  const end = `] ${formatTime(total)}`;
  const status = renderStatus({ elapsed, total, paused, endsAt });
  let space = width - textWidth(start) - textWidth(end);
  // In a narrow terminal the bar matters more, but "paused" must stay visible.
  const showStatus = paused || space - textWidth(status) >= 10;

  space = Math.max(0, showStatus ? space - textWidth(status) : space);

  const [done, left] = drawBar(bar, space, elapsed / total);
  const before = `${start}${done}`;
  const after = `${end}${showStatus ? status : ''}`;
  const [mainColor, emptyColor] = splitColors(color);

  if (!emptyColor) {
    return colorize(`${before}${left}${after}`, mainColor);
  }
  return colorize(before, mainColor) + colorize(left, emptyColor) + colorize(after, mainColor);
};

module.exports = {
  isColor, parseColor, splitColors, colorize, isBar, parseBar, renderBar, textWidth, truncate, cleanText,
};
