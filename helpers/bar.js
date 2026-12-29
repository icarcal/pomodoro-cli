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
const renderBar = ({ elapsed, total, paused, endsAt, label, task, color, width }) => {
  const names = [label, task && truncate(cleanText(task), Math.floor(width / 4))].filter(Boolean);
  const start = `${names.map((name) => `${name}  `).join('')}${formatTime(elapsed)} [`;
  const end = `] ${formatTime(total)}`;
  const status = renderStatus({ elapsed, total, paused, endsAt });
  let space = width - textWidth(start) - textWidth(end);
  // In a narrow terminal the bar matters more, but "paused" must stay visible.
  const showStatus = paused || space - textWidth(status) >= 10;

  space = Math.max(0, showStatus ? space - textWidth(status) : space);
  const filled = Math.floor(space * elapsed / total);
  const bar = `${'='.repeat(filled)}${' '.repeat(space - filled)}`;

  return colors[color](`${start}${bar}${end}${showStatus ? status : ''}`);
};

module.exports = { isColor, parseColor, renderBar, textWidth, cleanText };
