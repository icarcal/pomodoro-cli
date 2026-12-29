const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { textWidth } = require('../helpers/bar');
const { addSession } = require('../models/history');
const {
  DEFAULT_FILE, addTask, listTasks, getTask, finishTask, removeTask, resolveTask,
} = require('../models/tasks');

let dir;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-tasks-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('task file', () => {
  let file;

  beforeEach(() => {
    file = path.join(dir, 'tasks.json');
  });

  test('defaults to a file in the home directory, looked up at call time', (t) => {
    t.mock.method(os, 'homedir', () => dir);
    assert.equal(DEFAULT_FILE(), path.join(dir, '.pomodoro-tasks.json'));

    addTask({ name: 'write report' });
    assert.ok(fs.existsSync(path.join(dir, '.pomodoro-tasks.json')));
    assert.equal(resolveTask(1), 'write report');
  });

  test('starts empty and does not create the file when reading', () => {
    assert.deepEqual(listTasks(file), []);
    assert.equal(getTask(1, file), undefined);
    assert.equal(fs.existsSync(file), false);
  });

  test('saves tasks and leaves no temporary files', () => {
    const one = addTask({ name: 'one', estimate: 4 }, file);
    const two = addTask({ name: 'two' }, file);

    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {
      nextId: 3,
      tasks: [
        { id: 1, name: 'one', estimate: 4, created: one.created },
        { id: 2, name: 'two', created: two.created },
      ],
    });
    assert.deepEqual(fs.readdirSync(dir), ['tasks.json']);
  });

  test('is only readable by its owner', { skip: process.platform === 'win32' }, () => {
    addTask({ name: 'one' }, file);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  });

  test('keeps a link to another folder', { skip: process.platform === 'win32' }, () => {
    const target = path.join(dir, 'synced.json');
    addTask({ name: 'one' }, target);
    fs.symlinkSync(target, file);
    addTask({ name: 'two' }, file);
    assert.ok(fs.lstatSync(file).isSymbolicLink());
    assert.equal(listTasks(target).length, 2);
  });

  test('never reuses the id of a removed task', () => {
    addTask({ name: 'one' }, file);
    addTask({ name: 'two' }, file);
    assert.equal(removeTask(2, file).name, 'two');
    removeTask(1, file);
    assert.equal(addTask({ name: 'three' }, file).id, 3);
  });

  test('cleans names and rejects empty ones', () => {
    assert.equal(addTask({ name: '  \u001b[31mwrite\nreport\u0007 ' }, file).name, 'write report');
    assert.throws(() => addTask({ name: ' \n\t' }, file), /must not be empty/);
  });

  test('rejects estimates that the file could not store', () => {
    [0, 1.5, Infinity].forEach((estimate) => {
      assert.throws(() => addTask({ name: 'one', estimate }, file), /whole number/);
    });
    assert.equal(fs.existsSync(file), false);
  });

  test('rejects the name of an unfinished task, but not of a finished one', () => {
    addTask({ name: 'one' }, file);
    assert.throws(() => addTask({ name: ' one ' }, file), /Task 1 already has the name "one"/);
    finishTask(1, file);
    assert.equal(addTask({ name: 'one' }, file).id, 2);
  });

  test('finishes a task once and keeps the first date', () => {
    addTask({ name: 'one' }, file);
    const { done } = finishTask(1, file);
    assert.equal(new Date(done).toISOString(), done);

    const saved = fs.readFileSync(file, 'utf8');
    assert.equal(finishTask(1, file).done, done);
    assert.equal(fs.readFileSync(file, 'utf8'), saved);
  });

  test('returns undefined for an unknown id', () => {
    addTask({ name: 'one' }, file);
    assert.equal(finishTask(2, file), undefined);
    assert.equal(removeTask(2, file), undefined);
    assert.equal(listTasks(file).length, 1);
  });

  test('resolves only unfinished tasks', () => {
    addTask({ name: 'one' }, file);
    assert.equal(resolveTask(1, file), 'one');
    assert.throws(() => resolveTask(2, file), /There is no task 2/);
    finishTask(1, file);
    assert.throws(() => resolveTask(1, file), /Task 1 is already done: one/);
  });

  test('accepts a byte order mark', () => {
    fs.writeFileSync(file, '\uFEFF{"nextId":2,"tasks":[{"id":1,"name":"one"}]}');
    assert.equal(getTask(1, file).name, 'one');
  });

  test('never overwrites a damaged file', () => {
    const withTasks = (nextId, ...tasks) => JSON.stringify({ nextId, tasks });
    const damaged = [
      '',
      '{"nextId":2,"tas',
      'null',
      '[]',
      '{"tasks":[]}',
      '{"nextId":1}',
      withTasks(1, { id: 1, name: 'one' }),
      withTasks(3, { id: 1, name: 'one' }, { id: 1, name: 'two' }),
      withTasks(2, null),
      withTasks(2, { id: '1', name: 'one' }),
      withTasks(2, { id: 1, name: '' }),
      withTasks(2, { id: 1, name: '\u001b[31mred' }),
      withTasks(2, { id: 1, name: 'one', estimate: 'four' }),
      withTasks(2, { id: 1, name: 'one', done: true }),
    ];

    damaged.forEach((content) => {
      fs.writeFileSync(file, content);
      [
        () => addTask({ name: 'new' }, file),
        () => listTasks(file),
        () => finishTask(1, file),
        () => removeTask(1, file),
      ].forEach((action) => {
        assert.throws(action, (err) => err.message.startsWith(`${file}: The task list is `), content);
      });
      assert.equal(fs.readFileSync(file, 'utf8'), content);
    });
  });

  test('keeps the old list when saving fails', (t) => {
    addTask({ name: 'one' }, file);
    t.mock.method(fs, 'renameSync', () => { throw new Error('disk error'); });

    assert.throws(() => addTask({ name: 'two' }, file), /Could not save the task list \(disk error\)/);
    assert.deepEqual(listTasks(file).map(({ name }) => name), ['one']);
    assert.deepEqual(fs.readdirSync(dir), ['tasks.json']);
  });
});

describe('task commands', () => {
  const SCRIPT = `
    const { Command } = require('commander');
    const program = new Command('pomodoro-cli');
    require('./commands/task').addTaskCommands(program);
    program.parse(process.argv.slice(1), { from: 'user' });
  `;

  const run = (...args) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, ['-e', SCRIPT, '--', 'task', ...args], {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, HOME: dir, USERPROFILE: dir },
      encoding: 'utf8',
      timeout: 30000,
    });
    return { code: status, stdout, stderr };
  };

  const succeeds = (stdout) => ({ code: 0, stdout, stderr: '' });
  const fails = (stderr) => ({ code: 1, stdout: '', stderr });

  test('adds, lists, finishes and removes tasks', () => {
    assert.deepEqual(run('add', 'write', 'report', '-e', '4'), succeeds('Added 1: write report\n'));
    assert.deepEqual(run('add', 'call Ana'), succeeds('Added 2: call Ana\n'));

    const history = path.join(dir, '.pomodoro-history.jsonl');
    ['write report', 'write report', 'write', undefined].forEach((task) => {
      addSession({ end: new Date(), minutes: 25, task }, history);
    });

    const hint = '\nStart one with: pomodoro-cli --task <id>\n';
    const both = `1  write report  2/4\n2  call Ana      0\n${hint}`;
    assert.deepEqual(run('list'), succeeds(both));
    assert.deepEqual(run(), succeeds(both));

    assert.deepEqual(run('done', '1'), succeeds('Finished 1: write report\n'));
    assert.deepEqual(run(), succeeds(`2  call Ana  0\n${hint}`));
    assert.deepEqual(run('--all'), succeeds(`1  write report  2/4  done\n2  call Ana      0\n${hint}`));

    assert.deepEqual(run('remove', '2'), succeeds('Removed 2: call Ana\n'));
    assert.match(run().stdout, /^No unfinished tasks\. Add one with/);
  });

  test('does not count the pomodoros of an older task with the same name', () => {
    const history = path.join(dir, '.pomodoro-history.jsonl');
    addSession({ end: new Date(Date.now() - 60000), minutes: 25, task: 'report' }, history);
    run('add', 'report');
    assert.match(run().stdout, /^1 {2}report {2}0\n/);
  });

  test('explains how to add the first task', () => {
    assert.deepEqual(run(), succeeds('No tasks yet. Add one with: pomodoro-cli task add <name>\n'));
  });

  test('aligns emoji and CJK names', () => {
    ['plain', '🍅 tomato', '日本語'].forEach((name) => run('add', name));
    const rows = run('list').stdout.split('\n').slice(0, 3);
    assert.deepEqual(rows.map(textWidth), [15, 15, 15]);
  });

  test('prints errors on one line, with exit code 1', () => {
    assert.deepEqual(run('done', '7'), fails('There is no task 7.\n'));
    assert.deepEqual(run('remove', '7'), fails('There is no task 7.\n'));
    assert.deepEqual(run('add', ' '), fails('The name of a task must not be empty.\n'));

    const file = path.join(dir, '.pomodoro-tasks.json');
    fs.writeFileSync(file, '{');
    assert.deepEqual(run(), fails(`${file}: The task list is not valid JSON. Fix or delete the file.\n`));
  });

  test('rejects invalid numbers', () => {
    [['done', 'x'], ['remove', '0'], ['add', 'one', '-e', '1.5']].forEach((args) => {
      const { code, stderr } = run(...args);
      assert.equal(code, 1);
      assert.match(stderr, /must be a whole number, 1 or more/);
    });
    assert.equal(fs.existsSync(path.join(dir, '.pomodoro-tasks.json')), false);
  });
});
