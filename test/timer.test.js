'use strict';

const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');
const { stripVTControlCharacters } = require('util');
const { pomodoroConfig, choosePomodoro } = require('../models/pomodoro');
const createCycle = require('../models/cycle');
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
    [{ timer: 45, shortbreak: true }, 'timer', 45],
    [{ shortbreak: true, minutes: { shortBreak: 7 } }, 'shortBreak', 7]];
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

describe('createCycle', () => {
  it('takes a long break after the last round and starts again', () => {
    const cycle = createCycle({ rounds: 2, timer: 50 });
    const labels = Array.from({ length: 5 }, () => cycle.next().value).map(({ label, minutes }) => `${label}, ${minutes}`);
    assert.deepStrictEqual(labels, ['Work 1/2, 50', 'Short break, 5', 'Work 2/2, 50', 'Long break, 10', 'Work 1/2, 50']);
  });

  it('uses the times from the settings', () => {
    const cycle = createCycle({ rounds: 1, minutes: { work: 40, longBreak: 20 } });
    assert.deepStrictEqual([cycle.next().value.minutes, cycle.next().value.minutes], [40, 20]);
  });

  it('uses the normal work time by default', () => {
    assert.strictEqual(createCycle({ rounds: 4 }).next().value.minutes, 25);
  });
});

describe('Timer', () => {
  it('does not count the time it is paused', () => {
    let now = 0;
    const timer = new Timer(60, () => now);
    now = 10000;
    timer.togglePause();
    now = 500000;
    assert.strictEqual(timer.elapsed, 10);
    assert.strictEqual(timer.endsAt.getTime(), 550000);
    timer.togglePause();
    now = 520000;
    assert.strictEqual(timer.elapsed, 30);
    assert.strictEqual(timer.endsAt.getTime(), 550000);
  });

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
    elapsed: 450, total: 1500, endsAt: new Date(2026, 0, 1, 14, 32), color: 'red', width: 40, ...options,
  }));

  it('shows the times and the progress', () => {
    assert.strictEqual(render(), `00:00 [${' '.repeat(26)}] 25:00`.replace('00:00', '07:30').replace(/ {7}/, '======='));
  });

  it('shows the time left when there is room', () => {
    assert.match(render({ width: 80 }), /\] 25:00 {2}17:30 left, ends .*32/);
  });

  it('shows that it is paused, even in a narrow terminal', () => {
    assert.match(render({ paused: true }), /\] 25:00 {2}paused$/);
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
