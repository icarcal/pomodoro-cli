/**
 * The task list, stored as one JSON file: { nextId, tasks: [{ id, name, estimate?, created?, done? }] }
 */
const { randomUUID } = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { cleanText } = require('../helpers/bar');

const DEFAULT_FILE = () => path.join(os.homedir(), '.pomodoro-tasks.json');

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isPositiveInteger = (value) => Number.isSafeInteger(value) && value >= 1;
const isDate = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));

const isTask = (task) => (
  isObject(task)
  && isPositiveInteger(task.id)
  // The name is printed, so a file edited by hand must not contain escape sequences either.
  && typeof task.name === 'string' && task.name !== '' && task.name === cleanText(task.name)
  && (task.estimate === undefined || isPositiveInteger(task.estimate))
  && [task.created, task.done].every((date) => date === undefined || isDate(date))
);

const isTaskList = (data) => (
  isObject(data)
  && isPositiveInteger(data.nextId)
  && Array.isArray(data.tasks)
  && data.tasks.every((task) => isTask(task) && task.id < data.nextId)
  && new Set(data.tasks.map(({ id }) => id)).size === data.tasks.length
);

const readTaskList = (file) => {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      return { nextId: 1, tasks: [] };
    }
    throw new Error(`${file}: Could not read the task list (${err.message}).`, { cause: err });
  }

  let data;
  try {
    // Notepad on Windows can add a byte order mark, which JSON.parse rejects.
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new Error(`${file}: The task list is not valid JSON. Fix or delete the file.`, { cause: err });
  }
  if (!isTaskList(data)) {
    throw new Error(`${file}: The task list is damaged. Fix or delete the file.`);
  }
  return data;
};

// The file can be a link into a synced folder, which must stay a link.
const followLink = (file) => {
  try {
    return fs.realpathSync(file);
  } catch {
    return file;
  }
};

// Renaming a complete file means an interrupted write cannot damage the list.
const writeTaskList = (data, file) => {
  const target = followLink(file);
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporary, target);
  } catch (err) {
    fs.rmSync(temporary, { force: true });
    throw new Error(`${file}: Could not save the task list (${err.message}).`, { cause: err });
  }
};

const addTask = ({ name, estimate }, file = DEFAULT_FILE()) => {
  const cleanName = cleanText(name);
  if (!cleanName) {
    throw new Error('The name of a task must not be empty.');
  }
  if (estimate !== undefined && !isPositiveInteger(estimate)) {
    throw new Error('The estimate must be a whole number of pomodoros, 1 or more.');
  }

  const data = readTaskList(file);
  // The history links to tasks by name, so two open tasks would share their pomodoros.
  const existing = data.tasks.find((task) => !task.done && task.name === cleanName);
  if (existing) {
    throw new Error(`Task ${existing.id} already has the name "${cleanName}".`);
  }

  const task = { id: data.nextId, name: cleanName, estimate, created: new Date().toISOString() };
  writeTaskList({ ...data, nextId: data.nextId + 1, tasks: [...data.tasks, task] }, file);
  return task;
};

const listTasks = (file = DEFAULT_FILE()) => readTaskList(file).tasks;

const getTask = (id, file = DEFAULT_FILE()) => listTasks(file).find((task) => task.id === id);

const finishTask = (id, file = DEFAULT_FILE()) => {
  const data = readTaskList(file);
  const task = data.tasks.find((item) => item.id === id);
  if (task && !task.done) {
    task.done = new Date().toISOString();
    writeTaskList(data, file);
  }
  return task;
};

const removeTask = (id, file = DEFAULT_FILE()) => {
  const data = readTaskList(file);
  const task = data.tasks.find((item) => item.id === id);
  if (task) {
    writeTaskList({ ...data, tasks: data.tasks.filter((item) => item !== task) }, file);
  }
  return task;
};

/**
 * Returns the name of an unfinished task, to start a timer for it
 */
const resolveTask = (id, file = DEFAULT_FILE()) => {
  const task = getTask(id, file);
  if (!task) {
    throw new Error(`There is no task ${id}. See the list with: pomodoro-cli task list`);
  }
  if (task.done) {
    throw new Error(`Task ${id} is already done: ${task.name}`);
  }
  return task.name;
};

module.exports = { DEFAULT_FILE, addTask, listTasks, getTask, finishTask, removeTask, resolveTask };
