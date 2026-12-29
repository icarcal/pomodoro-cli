'use strict';

const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');
const { stripVTControlCharacters } = require('util');
const { pomodoroConfig, choosePomodoro } = require('../models/pomodoro');
const Timer = require('../models/timer');
const { renderBar, textWidth } = require('../helpers/bar');
const { formatTime } = require('../helpers/time');

describe('formatTime', () => {
  for (const [seconds, expected] of [[0, '00:00'], [59.9, '00:59'], [1500, '25:00'], [5400, '90:00'], [6000, '100:00']]) {
    it(`formats ${seconds} seconds as ${expected}`, () => assert.strictEqual(formatTime(seconds), expected));
  }
});

describe('choosePomodoro', () => {
  const cases = [[{}, 'work', 25], [{ shortbreak: true }, 'shortBreak', 5], [{ longbreak: true }, 'longBreak', 10],
    [{ timer: 45, shortbreak: true }, 'timer', 45]];
  for (const [options, type, minutes] of cases) {
    it(`chooses ${type} for ${JSON.stringify(options)}`, () => {
      const pomodoro = choosePomodoro(options);
      assert.strictEqual(pomodoro.type, type);
      assert.strictEqual(pomodoro.minutes, minutes);
    });
  }

  it('has a message and an existing sound for every type', () => {
    for (const { message, sound } of Object.values(pomodoroConfig)) {
      assert.ok(message);
      assert.ok(fs.existsSync(path.join(__dirname, '../sounds', sound)));
    }
  });
});

describe('Timer', () => {
  it('follows the clock, however late it is checked', () => {
    let now = 1000;
    const timer = new Timer(60, () => now);
    now += 59999;
    assert.strictEqual(timer.done, false);
    now += 3600000;
    assert.strictEqual(timer.done, true);
    assert.strictEqual(timer.elapsed, 60);
  });

  it('does not go negative when the clock is set back', () => {
    let now = 1000;
    const timer = new Timer(60, () => now);
    now = 0;
    assert.strictEqual(timer.elapsed, 0);
  });
});

describe('renderBar', () => {
  const render = (options) => stripVTControlCharacters(renderBar({
    elapsed: 450, total: 1500, color: 'red', width: 40, ...options,
  }));

  it('shows the times and the progress', () => {
    assert.strictEqual(render(), `00:00 [${' '.repeat(26)}] 25:00`.replace('00:00', '07:30').replace(/ {7}/, '======='));
  });

  it('fits the width with any task', () => {
    for (const task of ['email', 'a very long task name that cannot fit in here', '🍅🍅🍅🍅🍅🍅🍅🍅🍅🍅', '日本語の長いタスクの名前です']) {
      assert.strictEqual(textWidth(render({ task })), 40, task);
    }
  });

  it('removes control characters from the task', () => {
    assert.ok(render({ task: '\x1b[2Jone\ntwo\x07' }).startsWith('one two  07:30'));
  });

  it('does not fail in a tiny terminal', () => assert.ok(render({ width: 3, task: 'email' })));
});
