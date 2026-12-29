'use strict';

const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');
const { stripVTControlCharacters } = require('util');
const colors = require('colors/safe');
const { pomodoroConfig, choosePomodoro } = require('../models/pomodoro');
const createIdeaPicker = require('../models/breakIdeas');
const createCycle = require('../models/cycle');
const Timer = require('../models/timer');
const { isBar, renderBar, textWidth } = require('../helpers/bar');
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

describe('createIdeaPicker', () => {
  it('never repeats an idea right away', () => {
    const pick = createIdeaPicker(['walk', 'drink'], () => 0);
    assert.deepStrictEqual([pick(), pick(), pick()], ['walk', 'drink', 'walk']);
  });

  it('works with a single idea', () => {
    const pick = createIdeaPicker(['walk']);
    assert.deepStrictEqual([pick(), pick()], ['walk', 'walk']);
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

  it('can be extended', () => {
    let now = 0;
    const timer = new Timer(60, () => now);
    now = 59000;
    timer.extend(300);
    now = 60000;
    assert.strictEqual(timer.done, false);
    assert.strictEqual(timer.endsAt.getTime(), 360000);
  });

  it('does not go negative when the clock is set back', () => {
    let now = 1000;
    const timer = new Timer(60, () => now);
    now = 0;
    assert.strictEqual(timer.elapsed, 0);
  });
});

describe('isBar', () => {
  for (const text of ['= ', '#-', '=>-', '🍅·', '👩‍💻🔥·']) {
    it(`accepts ${JSON.stringify(text)}`, () => assert.strictEqual(isBar(text), true));
  }
  for (const text of ['', '=', '====', '=\n', '\x1b[', '=\u200b', '=\t']) {
    it(`rejects ${JSON.stringify(text)}`, () => assert.strictEqual(isBar(text), false));
  }
});

describe('renderBar', () => {
  const render = (options) => stripVTControlCharacters(renderBar({
    elapsed: 450, total: 1500, endsAt: new Date(2026, 0, 1, 14, 32), color: 'red', bar: '= ', width: 40, ...options,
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

  it('uses custom characters', () => {
    assert.match(render({ bar: '#-' }), /\[#{7}-{19}\]/);
    assert.match(render({ bar: '=>-' }), /\[={6}>-{19}\]/);
    assert.match(render({ bar: '=>-', elapsed: 1500 }), /\[={26}\]/);
  });

  it('keeps the same width with wide characters, at any point', () => {
    for (const bar of ['🍅·', '🍅🔥🌱', '█░', '▶️-', '👩‍💻·', '日本']) {
      for (let elapsed = 0; elapsed <= 1500; elapsed += 50) {
        for (const width of [39, 40]) {
          assert.strictEqual(textWidth(render({ bar, elapsed, width })), width, `${bar} ${elapsed}`);
        }
      }
    }
  });

  it('keeps emoji whole in every color', (t) => {
    const { enabled } = colors;
    colors.enable();
    t.after(() => { colors.enabled = enabled; });
    for (const color of ['green', 'bgBlue', 'rainbow', 'zebra', 'america', 'random']) {
      // Half an emoji only becomes visible as an error when it is written as UTF-8.
      const written = Buffer.from(renderBar({
        elapsed: 450, total: 1500, endsAt: new Date(), color, bar: '👩‍💻·', task: '🍅', width: 40,
      })).toString();
      assert.match(stripVTControlCharacters(written), /^🍅 {2}07:30 \[(👩‍💻)+·+\] 25:00$/u, color);
    }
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
