#!/usr/bin/env node
'use strict';

const { program, Option } = require('commander');
const { showStatus, pauseTimer, skipTimer } = require('./commands/remote');
const showStats = require('./commands/stats');
const start = require('./commands/start');
const { addTaskCommands } = require('./commands/task');
const { parseBar, parseColor } = require('./helpers/bar');
const { getGoal, getOptions } = require('./helpers/options');
const { parseTheme, themes } = require('./helpers/themes');
const { parseWholeNumber } = require('./helpers/time');
const { version } = require('./package.json');

const SHELL_WARNING = 'WARNING: it runs in a shell with your permissions, use with caution!';

program
  .name('pomodoro-cli')
  .description('A simple pomodoro timer for the terminal')
  .version(version)
  // Otherwise `task add call -t 5 mum` would lose the "-t 5".
  .enablePositionalOptions()
  .option('-s, --shortbreak', 'Start a short break')
  .option('-l, --longbreak', 'Start a long break')
  .option('-t, --timer <minutes>', 'Set the time in minutes', parseWholeNumber)
  .addOption(new Option('--cycle', 'Alternate work and breaks until you quit; -t sets the work time')
    .conflicts(['shortbreak', 'longbreak']))
  .option('--rounds <number>', 'Work sessions before a long break, with --cycle', parseWholeNumber, 4)
  .option('--confirm', 'Wait for a key before each new timer, with --cycle')
  .addOption(new Option('--no-confirm').hideHelp())
  .option('-a, --add-task <task>', 'Show what you are working on')
  .addOption(new Option('--task <id>', 'Work on a task from your list (see the task command)')
    .argParser(parseWholeNumber)
    .conflicts('addTask'))
  .option('-c, --progress-color <color>', 'Color of the timer, or two for the filled and empty parts, such as green,gray', parseColor, 'red')
  .option('--theme <name>', `Color and bar in one: ${Object.keys(themes).join(', ')}`, parseTheme)
  .option('--big', 'Fill the terminal with a big clock')
  .addOption(new Option('--no-big').hideHelp())
  .option('-b, --bar <characters>', 'Characters of the progress bar: filled and empty, with an optional tip between them', parseBar, '= ')
  .option('-p, --play-sound <filepath>', 'Play your own sound file at the end, instead of the built-in one')
  .option('--no-sound', 'Do not play any sound')
  .option('--player-binary <name>', 'Program that plays the sound (default: the first one found)')
  .option('--start-command <command>', `Run a command when the timer starts. ${SHELL_WARNING}`)
  .option('--end-command <command>', `Run a command when the timer ends. ${SHELL_WARNING}`)
  .option('--interrupt-command <command>', `Run a command when you quit before the end. ${SHELL_WARNING}`)
  .addHelpText('after', '\nSet your own defaults in ~/.pomodororc.json')
  .action(() => start(getOptions(program)));

program
  .command('stats')
  .description('Show your finished pomodoros')
  .option('--year', 'Show the last year as a calendar')
  .option('--csv', 'Print every session as CSV, for a spreadsheet')
  .action((options) => showStats({ ...options, goal: getGoal() }));

addTaskCommands(program);

program
  .command('status')
  .description('Show the running timer, from any terminal')
  .option('--json', 'Print every detail as JSON')
  .action((options) => showStatus(options));

program
  .command('pause')
  .description('Pause or resume the running timer, from any terminal')
  .action(() => pauseTimer());

program
  .command('skip')
  .description('Skip the running timer, from any terminal')
  .action(() => skipTimer());

program.parse();
