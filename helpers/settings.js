const fs = require('fs');
const os = require('os');
const path = require('path');

class SettingsError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'SettingsError';
  }
}

const DEFAULT_FILE = () => path.join(os.homedir(), '.pomodororc.json');

const isPositiveInteger = (value) => Number.isInteger(value) && value >= 1;
const isText = (value) => typeof value === 'string' && value.trim() !== '';

const MINUTES = { isValid: isPositiveInteger, expected: 'a whole number of minutes, 1 or more' };
const SWITCH = { isValid: (value) => typeof value === 'boolean', expected: 'true or false' };
const TEXT = { isValid: isText, expected: 'a non-empty string' };

const RULES = {
  work: MINUTES,
  shortBreak: MINUTES,
  longBreak: MINUTES,
  rounds: { isValid: isPositiveInteger, expected: 'a whole number, 1 or more' },
  goal: { isValid: isPositiveInteger, expected: 'a whole number of pomodoros per day, 1 or more' },
  color: {
    isValid: (value, { isColor }) => isText(value) && (!isColor || isColor(value)),
    expected: 'the name of a color, such as "red", or two, such as "green,gray"',
  },
  bar: {
    isValid: (value, { isBar }) => isText(value) && (!isBar || isBar(value)),
    expected: '2 characters, filled and empty, such as "#-", or 3 with a tip, such as "=>-"',
  },
  theme: {
    isValid: (value, { isTheme }) => isText(value) && (!isTheme || isTheme(value)),
    expected: 'the name of a theme, such as "tomato"',
  },
  big: SWITCH,
  sound: {
    isValid: (value) => typeof value === 'boolean' || isText(value),
    expected: 'true, false or the path to a sound file',
  },
  playerBinary: TEXT,
  startCommand: TEXT,
  endCommand: TEXT,
  interruptCommand: TEXT,
  confirm: SWITCH,
  breakIdeas: {
    isValid: (value) => typeof value === 'boolean' || (Array.isArray(value) && value.length > 0 && value.every(isText)),
    expected: 'true, false or a list of ideas, such as ["stretch", "drink water"]',
  },
  history: SWITCH,
};

/**
 * Number of typos between two words: added, missing, wrong or swapped letters
 */
const countTypos = (a, b) => {
  const distance = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  distance[0] = Array.from({ length: b.length + 1 }, (_, j) => j);

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      distance[i][j] = Math.min(
        distance[i - 1][j] + 1,
        distance[i][j - 1] + 1,
        distance[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        distance[i][j] = Math.min(distance[i][j], distance[i - 2][j - 2] + 1);
      }
    }
  }

  return distance[a.length][b.length];
};

const findSimilarKey = (unknownKey) => {
  const typed = unknownKey.toLowerCase();
  const [closest] = Object.keys(RULES)
    .map((key) => ({
      key,
      typos: countTypos(typed, key.toLowerCase()),
      // Breaks ties: "sounds" is one typo away from both "rounds" and "sound".
      otherInitial: typed[0] === key[0] ? 0 : 1,
    }))
    .filter(({ key, typos }) => typos <= (key.length > 5 ? 2 : 1))
    .sort((a, b) => a.typos - b.typos || a.otherInitial - b.otherInitial);

  return closest && closest.key;
};

const findProblem = (key, value, options) => {
  // Object.hasOwn, because "constructor" and "__proto__" exist on every object.
  if (!Object.hasOwn(RULES, key)) {
    const similarKey = findSimilarKey(key);
    const hint = similarKey ? ` Did you mean "${similarKey}"?` : '';
    return `Unknown setting ${JSON.stringify(key)}.${hint}`;
  }

  const { isValid, expected } = RULES[key];
  return isValid(value, options) ? null : `"${key}" must be ${expected} (got ${JSON.stringify(value)}).`;
};

const resolveSound = (sound, file) => {
  if (/^~[\\/]/.test(sound)) {
    return path.join(os.homedir(), sound.slice(2));
  }
  return path.resolve(path.dirname(file), sound);
};

const readJson = (file) => {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      return {};
    }
    throw new SettingsError(`${file}: Could not read the file (${err.message}).`, { cause: err });
  }

  try {
    // Notepad on Windows can add a byte order mark, which JSON.parse rejects.
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (err) {
    // The parser can quote several lines of the file.
    const reason = err.message.replace(/\s+/g, ' ');
    throw new SettingsError(`${file}: The file is not valid JSON (${reason}).`, { cause: err });
  }
};

/**
 * Reads the settings file and returns only the settings it contains.
 * Throws a SettingsError that lists every problem, one per line.
 */
const loadSettings = (file = DEFAULT_FILE(), { isBar, isColor, isTheme } = {}) => {
  const settings = readJson(file);

  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new SettingsError(`${file}: The settings must be a JSON object, such as { "work": 25 }.`);
  }

  const problems = Object.keys(settings)
    .map((key) => findProblem(key, settings[key], { isBar, isColor, isTheme }))
    .filter(Boolean);

  if (problems.length > 0) {
    throw new SettingsError(problems.map((problem) => `${file}: ${problem}`).join('\n'));
  }

  if (typeof settings.sound === 'string') {
    settings.sound = resolveSound(settings.sound, file);
  }

  return settings;
};

module.exports = { DEFAULT_FILE, SettingsError, loadSettings };
