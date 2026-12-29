const fs = require('fs');
const { isBar, isColor } = require('./bar');
const { SettingsError, loadSettings } = require('./settings');

/**
 * Combines the command line with the settings file. The command line wins.
 */
const getOptions = (program) => {
  let settings;
  try {
    settings = loadSettings(undefined, { isBar, isColor });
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
  prefer('progressColor', settings.color);
  ['bar', 'confirm', 'rounds', 'playerBinary', 'startCommand', 'endCommand', 'interruptCommand']
    .forEach((name) => prefer(name, settings[name]));

  // Some players also accept a URL.
  if (options.sound && options.playSound && !/^\w+:\/\//.test(options.playSound) && !fs.existsSync(options.playSound)) {
    program.error(`Sound file not found: ${options.playSound}`);
  }

  options.minutes = { work: settings.work, shortBreak: settings.shortBreak, longBreak: settings.longBreak };
  options.history = settings.history !== false;
  options.breakIdeas = settings.breakIdeas ?? true;
  return options;
};

module.exports = getOptions;
