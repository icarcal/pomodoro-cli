const { stripVTControlCharacters } = require('util');
const colors = require('colors/safe');
const { InvalidArgumentError } = require('commander');
const { formatTime } = require('./time');

const isColor = (name) => Object.hasOwn(colors.styles, name) || Object.hasOwn(colors.maps, name);

const parseColor = (name) => {
  if (!isColor(name)) {
    throw new InvalidArgumentError('Try red, green, yellow, blue, magenta, cyan, white or rainbow.');
  }
  return name;
};

// Emoji and East Asian characters take two columns.
const isWide = (char) => /[\p{Extended_Pictographic}\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/u.test(char);
const textWidth = (text) => [...text].reduce((sum, char) => sum + (isWide(char) ? 2 : 1), 0);

const truncate = (text, width) => {
  if (textWidth(text) <= width) {
    return text;
  }
  let result = '';
  for (const char of text) {
    if (textWidth(result + char) > width - 1) {
      break;
    }
    result += char;
  }
  return `${result}…`;
};

const cleanText = (text) => stripVTControlCharacters(text).replace(/\p{Cc}+/gu, ' ').trim();

/**
 * Renders one line such as "write report  07:30 [====      ] 25:00", at most `width` columns.
 */
const renderBar = ({ elapsed, total, task, color, width }) => {
  const label = task ? `${truncate(cleanText(task), Math.floor(width / 3))}  ` : '';
  const start = `${label}${formatTime(elapsed)} [`;
  const end = `] ${formatTime(total)}`;
  const space = Math.max(0, width - textWidth(start) - textWidth(end));
  const filled = Math.floor(space * elapsed / total);

  return colors[color](`${start}${'='.repeat(filled)}${' '.repeat(space - filled)}${end}`);
};

module.exports = { isColor, parseColor, renderBar, textWidth, cleanText };
