const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_FILE, SettingsError, loadSettings } = require('../helpers/settings');

let dir;
let file;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-settings-'));
  file = path.join(dir, 'settings.json');
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const loadText = (text, options) => {
  fs.writeFileSync(file, text);
  return loadSettings(file, options);
};

const load = (settings, options) => loadText(JSON.stringify(settings), options);

const errorOf = (run) => {
  try {
    run();
  } catch (err) {
    assert.ok(err instanceof SettingsError, `Expected a SettingsError, got ${err.stack}`);
    assert.ok(err instanceof Error);
    assert.equal(err.name, 'SettingsError');
    return err.message;
  }
  return assert.fail('Expected a SettingsError');
};

test('the default file is looked up in the home directory on every call', (t) => {
  t.mock.method(os, 'homedir', () => dir);
  assert.equal(DEFAULT_FILE(), path.join(dir, '.pomodororc.json'));

  fs.writeFileSync(DEFAULT_FILE(), '{ "work": 30 }');
  assert.deepEqual(loadSettings(), { work: 30 });
});

test('a missing file gives no settings', () => {
  assert.deepEqual(loadSettings(file), {});
});

test('returns every valid setting', () => {
  const settings = {
    work: 50,
    shortBreak: 1,
    longBreak: 20,
    rounds: 4,
    color: 'green',
    sound: true,
    playerBinary: 'mplayer',
    startCommand: '~/start.sh  --now ',
    endCommand: 'echo done',
    interruptCommand: 'echo stopped',
    history: false,
  };
  assert.deepEqual(load(settings), settings);
});

test('returns only the settings that are present', () => {
  assert.deepEqual(load({}), {});
  assert.deepEqual(load({ rounds: 2 }), { rounds: 2 });
});

test('accepts a byte order mark', () => {
  assert.deepEqual(loadText('\uFEFF{ "work": 25 }'), { work: 25 });
});

test('rejects invalid values', () => {
  const minutes = 'a whole number of minutes, 1 or more';
  const text = 'a non-empty string';
  const cases = {
    work: [minutes, ['abc', '25', 0, -1, 1.5, null, true]],
    shortBreak: [minutes, [0]],
    longBreak: [minutes, [[]]],
    rounds: ['a whole number, 1 or more', [0, 2.5, '4']],
    color: ['the name of a color, such as "red", or two, such as "green,gray"', ['', 1, null]],
    sound: ['true, false or the path to a sound file', ['', ' ', 1, null, {}]],
    playerBinary: [text, ['', false]],
    startCommand: [text, ['', 1]],
    endCommand: [text, [' ']],
    interruptCommand: [text, [null]],
    history: ['true or false', ['true', 1, null]],
  };

  for (const [key, [expected, values]] of Object.entries(cases)) {
    for (const value of values) {
      assert.equal(
        errorOf(() => load({ [key]: value })),
        `${file}: "${key}" must be ${expected} (got ${JSON.stringify(value)}).`
      );
    }
  }
});

test('checks the color with isColor', () => {
  const isColor = (name) => name === 'red';
  assert.deepEqual(load({ color: 'red' }, { isColor }), { color: 'red' });
  assert.match(errorOf(() => load({ color: 'rde' }, { isColor })), /"color" must be .* \(got "rde"\)\.$/);
});

test('keeps sound switches and resolves sound paths', () => {
  const absolute = path.join(dir, 'other', 'bell.wav');

  assert.deepEqual(load({ sound: false }), { sound: false });
  assert.deepEqual(load({ sound: absolute }), { sound: absolute });
  assert.deepEqual(load({ sound: 'sounds/bell.wav' }), { sound: path.join(dir, 'sounds', 'bell.wav') });
  assert.deepEqual(load({ sound: '~/bell.wav' }), { sound: path.join(os.homedir(), 'bell.wav') });
  assert.deepEqual(load({ sound: '~\\bell.wav' }), { sound: path.join(os.homedir(), 'bell.wav') });
  assert.deepEqual(load({ sound: '~bell.wav' }), { sound: path.join(dir, '~bell.wav') });
});

test('suggests the closest setting for an unknown one', () => {
  const suggestions = {
    shortbreak: 'shortBreak',
    'long-break': 'longBreak',
    WORK: 'work',
    wrok: 'work',
    colour: 'color',
    sounds: 'sound',
    round: 'rounds',
    endComand: 'endCommand',
  };

  for (const [typed, expected] of Object.entries(suggestions)) {
    assert.equal(
      errorOf(() => load({ [typed]: 1 })),
      `${file}: Unknown setting "${typed}". Did you mean "${expected}"?`
    );
  }
});

test('treats names that exist on every object as unknown settings', () => {
  for (const key of ['__proto__', 'constructor', 'toString', 'language', '']) {
    assert.equal(errorOf(() => loadText(`{ "${key}": { "work": 1 } }`)), `${file}: Unknown setting "${key}".`);
  }
  assert.equal({}.work, undefined);
});

test('reports all problems, one per line', () => {
  assert.deepEqual(errorOf(() => load({ work: 'abc', rounds: 4, language: 'en', history: 1 })).split('\n'), [
    `${file}: "work" must be a whole number of minutes, 1 or more (got "abc").`,
    `${file}: Unknown setting "language".`,
    `${file}: "history" must be true or false (got 1).`,
  ]);
});

test('reports invalid JSON with the reason from the parser', () => {
  for (const text of ['', '{\n  "work": 25,\n}\n', '{\n  work: 25\n}\n']) {
    let reason;
    try {
      JSON.parse(text);
    } catch (err) {
      reason = err.message.replace(/\s+/g, ' ');
    }
    assert.equal(errorOf(() => loadText(text)), `${file}: The file is not valid JSON (${reason}).`);
  }
});

test('requires an object at the top level', () => {
  for (const text of ['[]', 'null', '25', '"work"', 'true']) {
    assert.equal(
      errorOf(() => loadText(text)),
      `${file}: The settings must be a JSON object, such as { "work": 25 }.`
    );
  }
});

test('reports a file that cannot be read', () => {
  const message = errorOf(() => loadSettings(dir));
  assert.ok(message.startsWith(`${dir}: Could not read the file (EISDIR`), message);
});
