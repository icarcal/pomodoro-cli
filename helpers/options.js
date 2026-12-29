const fs = require('fs');
const { resolveTask } = require('../models/tasks');
const { isBar, isColor } = require('./bar');
const { isTheme, themes } = require('./themes');
const { SettingsError, loadSettings } = require('./settings');

/**
 * Combines the command line with the settings file. The command line wins.
 */
const getOptions = (program) => {
  let settings;
  try {
    settings = loadSettings(undefined, { isBar, isColor, isTheme });
  } catch (err) {
    if (err instanceof SettingsError) {
      program.error(err.message);
    }
    throw err;
  }

  const options = program.opts();
  const prefer = (name, value) => {
    if (value !== undefined && program.getOptionValueSource(name) !== 'cli') {
      options[name] = value;
    }
  };
  const { sound } = settings;

  // Choosing a sound file on the command line also turns the sound back on.
  if (options.playSound === undefined) {
    prefer('sound', typeof sound === 'string' ? true : sound);
    options.playSound = typeof sound === 'string' ? sound : undefined;
  }
  // A theme on the command line replaces the look in the settings file. In the same place,
  // an exact color or bar wins over the theme.
  const theme = themes[options.theme || settings.theme] || {};
  const look = options.theme ? theme : { ...theme, ...settings };
  prefer('progressColor', look.color);
  prefer('bar', look.bar);
  ['big', 'confirm', 'rounds', 'playerBinary', 'startCommand', 'endCommand', 'interruptCommand']
    .forEach((name) => prefer(name, settings[name]));

  // Some players also accept a URL.
  if (options.sound && options.playSound && !/^\w+:\/\//.test(options.playSound) && !fs.existsSync(options.playSound)) {
    program.error(`Sound file not found: ${options.playSound}`);
  }

  if (options.task) {
    try {
      options.addTask = resolveTask(options.task);
    } catch (err) {
      program.error(err.message);
    }
  }

  options.minutes = { work: settings.work, shortBreak: settings.shortBreak, longBreak: settings.longBreak };
  options.history = settings.history !== false;
  // The goal counts the sessions in the history.
  options.goal = options.history ? settings.goal : undefined;
  options.breakIdeas = settings.breakIdeas ?? true;
  return options;
};

// Stats must work even when the settings file has a mistake.
const getGoal = () => {
  try {
    return loadSettings().goal;
  } catch {
    return undefined;
  }
};

module.exports = { getGoal, getOptions };
