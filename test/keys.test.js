'use strict';

const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawnSync } = require('child_process');
const { describe, it } = require('node:test');
const { stripVTControlCharacters } = require('util');
const { ROOT } = require('./support/cli');

const hasTerminal = process.platform !== 'win32' && spawnSync('python3', ['--version']).status === 0;

/**
 * Runs the CLI in a real terminal. Each step is [pattern to wait for, keys to type].
 * `shell` is a script that runs the CLI as "$@", and `prepare` fills the home folder.
 */
const runInTerminal = (steps, args, speed, { shell = '"$@"', prepare = () => {} } = {}) => new Promise((resolve, reject) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-'));
  const notifications = path.join(home, 'notifications');
  prepare(home);
  execFile('python3', [path.join(__dirname, 'support/terminal.py'), JSON.stringify(steps), 'sh', '-c', shell, 'sh',
    process.execPath, '-r', path.join(__dirname, 'support/fast.js'), 'index.js', '--no-sound', ...args], {
    cwd: ROOT,
    env: { ...process.env, HOME: home, NOTIFICATIONS: notifications, SPEED: String(speed), TERM: 'xterm' },
  }, (err, stdout) => {
    const shown = fs.existsSync(notifications);
    fs.rmSync(home, { recursive: true, force: true });
    if (err) {
      reject(err);
      return;
    }
    const lines = stdout.split('\n');
    const code = lines.pop();
    resolve({ code, raw: lines.join('\n'), text: stripVTControlCharacters(lines.join('\n')), shown });
  });
});

describe('keys', { skip: !hasTerminal, concurrency: 4 }, () => {
  it('q quits without a notification', async () => {
    const { code, text, shown } = await runInTerminal([['left', 'qqs']], ['-t', '100'], 1);
    assert.strictEqual(code, '0');
    assert.match(text, /space: pause/);
    assert.strictEqual(shown, false);
  });

  it('Ctrl+C exits with code 130', async () => {
    const { code } = await runInTerminal([['left', '\x03']], ['-t', '100'], 1);
    assert.strictEqual(code, '130');
  });

  it('space pauses and resumes', async () => {
    // At this speed the timer would end in 0.6 seconds, long before the pause is over.
    const { code, text, shown } = await runInTerminal([['left', ' '], ['paused.*paused.*paused.*paused', ' ']], ['-t', '10'], 1000);
    assert.strictEqual(code, '0');
    assert.match(text, /paused/);
    assert.strictEqual(shown, true);
  });

  it('s goes to the next timer in a cycle', async () => {
    const { code, text } = await runInTerminal([['Work 1/4', 's'], ['Short break', 's'], ['Work 2/4', 'q']], ['--cycle'], 1);
    assert.strictEqual(code, '0');
    assert.match(text, /Work 2\/4/);
  });

  it('+ adds 5 minutes', async () => {
    const { code } = await runInTerminal([['\\] 100:00', '++'], ['\\] 110:00', 'q']], ['-t', '100'], 1);
    assert.strictEqual(code, '0');
  });

  it('waits for a key between timers with --confirm', async () => {
    const { code, text } = await runInTerminal([['Press space to start: Short break, 5 min', ' '], ['Idea for your break.*Short break', 'q']],
      ['--cycle', '--confirm', '-t', '1'], 100);
    assert.strictEqual(code, '0');
    assert.doesNotMatch(text, /Work 2\/4/);
  });

  it('handles keys that arrive together one by one', async () => {
    const skips = await runInTerminal([['Work 1/4', 'ss'], ['Work 2/4', 'q']], ['--cycle'], 1);
    assert.strictEqual(skips.code, '0');
    const pause = await runInTerminal([['Work 1/4', 's '], ['Short break.*paused', 'q']], ['--cycle'], 1);
    assert.strictEqual(pause.code, '0');
  });

  it('does not start another timer after quitting', async () => {
    const { code, text } = await runInTerminal([['Work 1/4', 'sq']], ['--cycle', '--interrupt-command', 'sleep 1'], 1);
    assert.strictEqual(code, '0');
    assert.doesNotMatch(text, /Work 2\/4/);
    const both = await runInTerminal([['Work 1/4', 'qs']], ['--cycle', '--interrupt-command', 'sleep 1'], 1);
    assert.doesNotMatch(both.text, /Short break/);
  });

  it('ignores function keys and Alt', async () => {
    // F2, F4 and Alt+Q contain the letters q and s.
    const { code, text } = await runInTerminal([['Work 1/4', '\x1bOQ\x1bOS\x1bq'], ['left.*left.*left', '\x03']], ['--cycle'], 1);
    assert.strictEqual(code, '130');
    assert.doesNotMatch(text, /Short break/);
  });

  it('s ends a single timer without a notification', async () => {
    const { code, shown } = await runInTerminal([['left', 's']], ['-t', '100'], 1);
    assert.strictEqual(code, '0');
    assert.strictEqual(shown, false);
  });

  it('shows the big clock and gives the normal screen back', async () => {
    const { code, raw } = await runInTerminal([['██', 'q']], ['-t', '100', '--big'], 1);
    assert.strictEqual(code, '0');
    assert.ok(raw.includes('\x1b[?1049h'));
    assert.ok(raw.lastIndexOf('\x1b[?1049l') > raw.lastIndexOf('\x1b[?1049h'));
    assert.ok(raw.lastIndexOf('\x1b[?25h') > raw.lastIndexOf('\x1b[?25l'));
  });

  it('leaves a working terminal when the big clock is killed', async () => {
    const { raw } = await runInTerminal([], ['-t', '100', '--big', '--start-command', 'sleep 2; kill $PPID'], 1, { shell: '"$@"; stty -a' });
    const settings = raw.slice(raw.lastIndexOf('\x1b[?1049l'));
    assert.ok(raw.includes('\x1b[?1049h'));
    assert.match(settings, /[^-]icanon/);
    assert.match(settings, /[^-]isig/);
    assert.match(settings, /[^-]echo\b/);
  });

  it('shows errors after the big clock closes', async () => {
    const { raw } = await runInTerminal([['Could not save the session', 'q']], ['-t', '1', '--cycle', '--big'], 60, {
      prepare: (home) => fs.mkdirSync(path.join(home, '.pomodoro-history.jsonl')),
    });
    assert.match(raw.slice(raw.lastIndexOf('\x1b[?1049l')), /Could not save the session/);
  });

  it('does not open the big clock from the background', async () => {
    const { raw, text } = await runInTerminal([], ['-t', '100', '--big'], 1, { shell: 'set -m; "$@" & sleep 2; kill $!; wait' });
    assert.match(text, /left/);
    assert.ok(!raw.includes('\x1b[?1049h'));
  });

  it('does not run the interrupt command for a timer that has not started', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-'));
    const file = path.join(dir, 'interrupted');
    const { code } = await runInTerminal([['Press space to start', 'q']],
      ['-t', '1', '--cycle', '--confirm', '--interrupt-command', `touch "${file}"`], 100);
    const interrupted = fs.existsSync(file);
    fs.rmSync(dir, { recursive: true });
    assert.strictEqual(code, '0');
    assert.strictEqual(interrupted, false);
  });

  it('uses a theme, and an exact bar wins over it', async () => {
    const theme = await runInTerminal([['left', 'q']], ['-t', '100', '--theme', 'blocks'], 1);
    assert.match(theme.text, /\[█*░+/);
    const bar = await runInTerminal([['left', 'q']], ['-t', '100', '--theme', 'blocks', '--bar', '#-'], 1);
    assert.match(bar.text, /\[#*-+/);
  });

  it('draws the bar with custom characters', async () => {
    const { text } = await runInTerminal([['left', 'q']], ['-t', '100', '--bar', '#-'], 1);
    assert.match(text, /\[#*-{10,}\]/);
  });

  it('shows the time left in the title of the tab and clears it', async () => {
    const { raw } = await runInTerminal([['left', 'q']], ['-t', '100', '-a', 'email'], 1);
    assert.ok(raw.includes('\x1b]0;100:00 email\x07'));
    assert.ok(raw.includes('\x1b]0;\x07'));
  });
});
