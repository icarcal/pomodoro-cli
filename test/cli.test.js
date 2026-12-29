'use strict';

const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { describe, it, before, after } = require('node:test');
const { runCli } = require('./support/cli');
const { version } = require('../package.json');

const waitFor = async (check) => {
  for (let i = 0; i < 100; i += 1) {
    if (check()) {
      return;
    }
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
  throw new Error('Timed out');
};

describe('cli', { concurrency: 4 }, () => {
  let dir;
  let script;
  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-'));
    // Written only once: a command of another test may be reading it.
    script = path.join(dir, 'save.js');
    fs.writeFileSync(script, `
      const { POMODORO_TYPE, POMODORO_MINUTES, POMODORO_TASK } = process.env;
      require('fs').writeFileSync(process.argv[2], [POMODORO_TYPE, POMODORO_MINUTES, POMODORO_TASK].join());
    `);
  });
  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // A command that writes the timer details to a file, in any shell.
  const saveDetails = (file) => `"${process.execPath}" "${script}" "${file}"`;
  const isWritten = (file) => () => fs.existsSync(file) && fs.readFileSync(file, 'utf8') !== '';

  it('prints the version', async () => {
    const { code, stdout } = await runCli(['--version']);
    assert.strictEqual(code, 0);
    assert.strictEqual(stdout.trim(), version);
  });

  it('shows one notification and exits when the timer ends', async () => {
    const { code, stderr, notifications } = await runCli(['-t', '1', '--no-sound']);
    assert.strictEqual(stderr, '');
    assert.strictEqual(code, 0);
    assert.strictEqual(notifications.length, 1);
    assert.match(notifications[0].message, /Time's up/);
    assert.strictEqual(notifications[0].sound, false);
    assert.ok(fs.existsSync(notifications[0].icon));
  });

  it('shows the task in the notification', async () => {
    const { notifications } = await runCli(['-t', '1', '--no-sound', '-a', 'write report']);
    assert.match(notifications[0].title, /write report/);
  });

  it('runs the start and end commands with the timer details', async () => {
    const start = path.join(dir, 'start');
    const end = path.join(dir, 'end');
    const { code } = await runCli(['-t', '1', '--no-sound', '-a', 'email',
      '--start-command', saveDetails(start), '--end-command', saveDetails(end)]);
    assert.strictEqual(code, 0);
    await waitFor(isWritten(start));
    await waitFor(isWritten(end));
    assert.strictEqual(fs.readFileSync(start, 'utf8'), 'timer,1,email');
    assert.strictEqual(fs.readFileSync(end, 'utf8'), 'timer,1,email');
  });

  it('keeps going when the sound player cannot start', async () => {
    const { code, stderr, notifications } = await runCli(['-t', '1', '--player-binary', 'no-such-player']);
    assert.strictEqual(code, 0);
    assert.match(stderr, /Could not play the sound: .*ENOENT/);
    assert.strictEqual(notifications.length, 1);
  });

  for (const value of ['abc', '0', '-5', '1.5', '10min']) {
    it(`rejects "${value}" as a time`, async () => {
      const { code, stderr } = await runCli([`--timer=${value}`]);
      assert.strictEqual(code, 1);
      assert.match(stderr, /whole number, 1 or more/);
    });
  }

  for (const value of ['nope', 'constructor']) {
    it(`rejects "${value}" as a color`, async () => {
      const { code, stderr } = await runCli(['-c', value]);
      assert.strictEqual(code, 1);
      assert.match(stderr, /Try red/);
    });
  }

  it('cycles through work and breaks without waiting for a key', async () => {
    const file = path.join(dir, 'cycle');
    const script = path.join(dir, 'append.js');
    fs.writeFileSync(script, "require('fs').appendFileSync(process.argv[2], process.env.POMODORO_TYPE + ' ')");
    const types = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split(' ') : []);
    const { notifications } = await runCli(['--cycle', '--rounds', '2', '-t', '5', '--no-sound',
      '--end-command', `"${process.execPath}" "${script}" "${file}"`], {
      onStart: (child) => waitFor(() => types().length >= 5).then(() => child.kill()),
    });
    assert.deepStrictEqual(types().slice(0, 5), ['work', 'shortBreak', 'work', 'longBreak', 'work']);
    assert.ok(notifications.length >= 5);
  });

  it('does not combine a cycle with a single break', async () => {
    const { code, stderr } = await runCli(['--cycle', '-s']);
    assert.strictEqual(code, 1);
    assert.match(stderr, /cannot be used with/);
  });

  const settings = (values) => ({ files: { '.pomodororc.json': JSON.stringify(values) } });

  it('saves finished work, but not breaks', async () => {
    const work = await runCli(['-t', '1', '--no-sound', '-a', 'email']);
    const { minutes, task } = JSON.parse(work.history);
    assert.deepStrictEqual({ minutes, task }, { minutes: 1, task: 'email' });
    const pause = await runCli(['-s'], settings({ shortBreak: 1, sound: false }));
    assert.strictEqual(pause.code, 0);
    assert.strictEqual(pause.history, '');
  });

  it('suggests something for the break when work ends', async () => {
    const custom = await runCli([], settings({ work: 1, sound: false, breakIdeas: ['juggle'] }));
    assert.match(custom.notifications[0].message, /Idea: juggle\./);
    const off = await runCli([], settings({ work: 1, sound: false, breakIdeas: false }));
    assert.doesNotMatch(off.notifications[0].message, /Idea/);
  });

  it('celebrates only the session that reaches the daily goal', async () => {
    const line = `${JSON.stringify({ end: new Date().toISOString(), minutes: 25 })}\n`;
    const run = (sessions) => runCli([], {
      files: {
        '.pomodororc.json': JSON.stringify({ work: 1, sound: false, goal: 2 }),
        '.pomodoro-history.jsonl': line.repeat(sessions),
      },
    });
    const [first, second, third] = await Promise.all([run(0), run(1), run(2)]);
    assert.doesNotMatch(first.notifications[0].message, /daily goal/);
    assert.match(second.notifications[0].message, /You reached your daily goal of 2!/);
    assert.doesNotMatch(third.notifications[0].message, /daily goal/);
  });

  it('does not repeat the goal message when another timer got there first', async () => {
    const line = `${JSON.stringify({ end: new Date().toISOString(), minutes: 25 })}\n`;
    const { notifications } = await runCli([], {
      ...settings({ work: 1, sound: false, goal: 1 }),
      env: { SPEED: '30' },
      onStart: (_child, home) => setTimeout(() => fs.appendFileSync(path.join(home, '.pomodoro-history.jsonl'), line), 1000),
    });
    assert.doesNotMatch(notifications[0].message, /daily goal/);
  });

  it('ignores the goal when the history is off', async () => {
    const { code, notifications } = await runCli([], settings({ work: 1, sound: false, goal: 1, history: false }));
    assert.strictEqual(code, 0);
    assert.doesNotMatch(notifications[0].message, /daily goal/);
  });

  it('starts a task from the list', async () => {
    const files = { '.pomodoro-tasks.json': JSON.stringify({ nextId: 2, tasks: [{ id: 1, name: 'email' }] }) };
    const { history } = await runCli(['-t', '1', '--no-sound', '--task', '1'], { files });
    assert.strictEqual(JSON.parse(history).task, 'email');
    const unknown = await runCli(['--task', '9'], { files });
    assert.strictEqual(unknown.code, 1);
    assert.strictEqual(unknown.stderr.trim().split('\n').length, 1);
  });

  it('keeps options after "task add" in the name or rejects them', async () => {
    const { code } = await runCli(['task', 'add', 'call', '-t', '5', 'mum']);
    assert.strictEqual(code, 1);
  });

  it('does not save anything when the history is off', async () => {
    const { code, history } = await runCli(['-t', '1'], settings({ history: false, sound: false }));
    assert.strictEqual(code, 0);
    assert.strictEqual(history, '');
  });

  it('uses the settings file, and the command line wins', async () => {
    const fromFile = path.join(dir, 'from-file');
    const fromArgs = path.join(dir, 'from-args');
    const files = settings({ work: 2, sound: false, endCommand: saveDetails(fromFile) });
    await runCli([], files);
    await waitFor(isWritten(fromFile));
    assert.strictEqual(fs.readFileSync(fromFile, 'utf8'), 'work,2,');
    await runCli(['-t', '1', '--end-command', saveDetails(fromArgs)], files);
    await waitFor(isWritten(fromArgs));
    assert.strictEqual(fs.readFileSync(fromArgs, 'utf8'), 'timer,1,');
    assert.strictEqual(fs.readFileSync(fromFile, 'utf8'), 'work,2,');
  });

  it('plays the sound from the command line even when the settings turn sound off', async () => {
    const { stderr } = await runCli(['-t', '1', '-p', 'package.json', '--player-binary', 'no-such-player'], settings({ sound: false }));
    assert.match(stderr, /Could not play the sound/);
  });

  it('explains mistakes in the settings file, but still shows the help', async () => {
    const files = settings({ work: 'abc' });
    const { code, stderr } = await runCli([], files);
    assert.strictEqual(code, 1);
    assert.match(stderr, /pomodororc\.json: "work" must be a whole number/);
    assert.strictEqual((await runCli(['--help'], files)).code, 0);
  });

  it('shows the stats', async () => {
    const line = JSON.stringify({ end: new Date().toISOString(), minutes: 25, task: 'email' });
    const { code, stdout } = await runCli(['stats'], { files: { '.pomodoro-history.jsonl': `${line}\n` }, env: { SPEED: '1' } });
    assert.strictEqual(code, 0);
    assert.match(stdout, /Today +1 pomodoro +25m/);
    assert.match((await runCli(['stats'])).stdout, /No finished pomodoros yet/);
  });

  it('rejects a sound file that does not exist', async () => {
    const { code, stderr } = await runCli(['-p', 'nope.wav']);
    assert.strictEqual(code, 1);
    assert.match(stderr, /Sound file not found: nope\.wav/);
  });

  it('rejects a mistyped command instead of starting a timer', async () => {
    const { code, history } = await runCli(['stat']);
    assert.strictEqual(code, 1);
    assert.strictEqual(history, '');
  });

  it('lets a slow end command finish', async () => {
    const file = path.join(dir, 'slow');
    const script = path.join(dir, 'slow.js');
    fs.writeFileSync(script, "setTimeout(() => require('fs').writeFileSync(process.argv[2], 'done'), 1500)");
    await runCli(['-t', '1', '--no-sound', '--end-command', `"${process.execPath}" "${script}" "${file}"`]);
    await waitFor(isWritten(file));
  });

  it('survives a player that Windows refuses to start', { skip: process.platform !== 'win32' }, async () => {
    const player = path.join(dir, 'player.cmd');
    fs.writeFileSync(player, 'exit 0');
    const { code, stderr } = await runCli(['-t', '1', '--player-binary', player]);
    assert.strictEqual(code, 0);
    assert.match(stderr, /Could not play the sound: .*EINVAL/);
  });

  it('lists the themes when the name is wrong', async () => {
    const { code, stderr } = await runCli(['--theme', 'nope']);
    assert.strictEqual(code, 1);
    assert.match(stderr, /tomato/);
    assert.match((await runCli([], settings({ theme: 'nope' }))).stderr, /"theme" must be/);
  });

  it('rejects a bar with the wrong number of characters', async () => {
    const { code, stderr } = await runCli(['--bar', '=']);
    assert.strictEqual(code, 1);
    assert.match(stderr, /Use 2 characters/);
    const fromFile = await runCli([], settings({ bar: '====' }));
    assert.strictEqual(fromFile.code, 1);
    assert.match(fromFile.stderr, /"bar" must be 2 characters/);
  });

  // Windows cannot send SIGINT to another process.
  it('runs the interrupt command on Ctrl+C', { skip: process.platform === 'win32' }, async () => {
    const started = path.join(dir, 'interrupt-started');
    const interrupted = path.join(dir, 'interrupted');
    const { code, notifications } = await runCli(['-t', '1000', '--no-sound',
      '--start-command', saveDetails(started), '--interrupt-command', saveDetails(interrupted)], {
      onStart: (child) => waitFor(isWritten(started)).then(() => child.kill('SIGINT')),
    });
    assert.strictEqual(code, 130);
    assert.strictEqual(notifications.length, 0);
    assert.strictEqual(fs.readFileSync(interrupted, 'utf8'), 'timer,1000,');
  });
});
