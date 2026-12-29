const { textWidth } = require('../helpers/bar');
const { parseWholeNumber } = require('../helpers/time');
const { readSessions } = require('../models/history');
const { addTask, listTasks, finishTask, removeTask, resolveTask } = require('../models/tasks');

const ADD_HINT = 'Add one with: pomodoro-cli task add <name>';
const START_HINT = 'Start one with: pomodoro-cli --task <id>';

const alignColumns = (rows) => {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => textWidth(row[column]))));
  const pad = (cell, width) => cell + ' '.repeat(width - textWidth(cell));

  return rows.map((row) => row.map((cell, column) => pad(cell, widths[column])).join('  ').trimEnd());
};

const formatTasks = (tasks, sessions) => {
  const rows = tasks.map(({ id, name, estimate, created, done }) => {
    // An older task may have had the same name.
    const since = created ? new Date(created) : new Date(0);
    const spent = sessions.filter(({ task, end }) => task === name && end >= since).length;
    return [String(id), name, estimate ? `${spent}/${estimate}` : String(spent), done ? 'done' : ''];
  });
  return alignColumns(rows).join('\n');
};

const add = (words, { estimate }) => {
  const { id, name } = addTask({ name: words.join(' '), estimate });
  console.log(`Added ${id}: ${name}`);
};

const list = ({ all }) => {
  const tasks = listTasks();
  const unfinished = tasks.filter(({ done }) => !done);
  const shown = all ? tasks : unfinished;

  if (shown.length === 0) {
    console.log(`${tasks.length > 0 ? 'No unfinished tasks.' : 'No tasks yet.'} ${ADD_HINT}`);
    return;
  }

  console.log(formatTasks(shown, readSessions().sessions));
  console.log(`\n${unfinished.length > 0 ? START_HINT : ADD_HINT}`);
};

// Runs `change` on a task and confirms it.
const changeTask = (change, verb) => (id) => {
  const task = change(id);
  if (!task) {
    throw new Error(`There is no task ${id}.`);
  }
  console.log(`${verb} ${id}: ${task.name}`);
};

const withPlainErrors = (action) => (...args) => {
  try {
    action(...args);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
};

const addTaskCommands = (program) => {
  const task = program
    .command('task')
    .description('Manage your task list');

  task
    .command('add')
    .description('Add a task')
    .argument('<name...>', 'Name of the task')
    .option('-e, --estimate <number>', 'Pomodoros you expect to need', parseWholeNumber)
    .action(withPlainErrors(add));

  task
    .command('list', { isDefault: true })
    .description('Show your tasks, with the pomodoros spent and expected')
    .option('--all', 'Include finished tasks')
    .action(withPlainErrors(list));

  task
    .command('done')
    .description('Mark a task as finished')
    .argument('<id>', 'Number of the task', parseWholeNumber)
    .action(withPlainErrors(changeTask(finishTask, 'Finished')));

  task
    .command('remove')
    .description('Delete a task')
    .argument('<id>', 'Number of the task', parseWholeNumber)
    .action(withPlainErrors(changeTask(removeTask, 'Removed')));
};

module.exports = { addTaskCommands, resolveTask };
