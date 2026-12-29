const { InvalidArgumentError } = require('commander');

const themes = {
  classic: { color: 'red', bar: '= ' },
  tomato: { color: 'red,gray', bar: '🍅·' },
  blocks: { color: 'cyan,gray', bar: '█░' },
  forest: { color: 'green,gray', bar: '🌲·' },
  ocean: { color: 'brightCyan,blue', bar: '≈⛵~' },
  rainbow: { color: 'rainbow,gray', bar: '━─' },
};

const isTheme = (name) => Object.hasOwn(themes, name);

const parseTheme = (name) => {
  if (!isTheme(name)) {
    throw new InvalidArgumentError(`Choose one of: ${Object.keys(themes).join(', ')}.`);
  }
  return name;
};

module.exports = { themes, isTheme, parseTheme };
