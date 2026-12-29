'use strict';

const assert = require('node:assert');
const path = require('path');
const { spawnSync } = require('child_process');
const { describe, it } = require('node:test');
const { stripVTControlCharacters } = require('util');
const colors = require('colors/safe');
const { isBar, isColor, parseColor, renderBar, textWidth } = require('../helpers/bar');
const { renderBigClock } = require('../helpers/bigClock');
const { themes, isTheme, parseTheme } = require('../helpers/themes');

const TIMER = { elapsed: 450, total: 1500, endsAt: new Date(2026, 0, 1, 14, 32), color: 'red', bar: '= ' };

const enableColors = (t) => {
  const { enabled } = colors;
  colors.enable();
  t.after(() => { colors.enabled = enabled; });
};

describe('isColor', () => {
  for (const color of ['red', 'rainbow', 'green,gray', 'green , gray', 'rainbow,gray']) {
    it(`accepts ${JSON.stringify(color)}`, () => {
      assert.strictEqual(isColor(color), true);
      assert.strictEqual(parseColor(color), color);
    });
  }
  for (const color of ['', ',', 'red,', ',red', 'red,nope', 'red,green,blue', 'red green', ' red', 'constructor', 'red,constructor']) {
    it(`rejects ${JSON.stringify(color)}`, () => {
      assert.strictEqual(isColor(color), false);
      assert.throws(() => parseColor(color), { code: 'commander.invalidArgument' });
    });
  }
});

describe('two colors', () => {
  it('colors only the empty part with the second one', (t) => {
    enableColors(t);
    const line = renderBar({ ...TIMER, color: 'green, gray', bar: '=>-', width: 40 });
    const [green, gray] = [(text) => `\x1b[32m${text}\x1b[39m`, (text) => `\x1b[90m${text}\x1b[39m`];
    assert.strictEqual(line, green(`07:30 [${'='.repeat(6)}>`) + gray('-'.repeat(19)) + green('] 25:00'));
  });

  it('keeps one color as a single piece', (t) => {
    enableColors(t);
    const line = renderBar({ ...TIMER, bar: '#-', width: 40 });
    assert.strictEqual(line, `\x1b[31m07:30 [${'#'.repeat(7)}${'-'.repeat(19)}] 25:00\x1b[39m`);
  });

  it('keeps emoji whole', (t) => {
    enableColors(t);
    for (const color of ['green,gray', 'rainbow,gray', 'red,zebra', 'random,america']) {
      const written = Buffer.from(renderBar({ ...TIMER, color, bar: '👩‍💻🌱', task: '🍅', width: 40 })).toString();
      const text = stripVTControlCharacters(written);
      assert.match(text, /^🍅 {2}07:30 \[(👩‍💻)+ ?(🌱)+\] 25:00$/u, color);
      assert.strictEqual(textWidth(text), 40);
    }
  });
});

describe('themes', () => {
  for (const [name, { color, bar }] of Object.entries(themes)) {
    it(`${name} is valid`, () => {
      assert.ok(isColor(color));
      assert.ok(isBar(bar));
      assert.strictEqual(parseTheme(name), name);
    });
  }

  it('lists the names when a theme does not exist', () => {
    assert.strictEqual(isTheme('constructor'), false);
    assert.throws(() => parseTheme('nope'), { code: 'commander.invalidArgument', message: /classic, tomato, .*rainbow/ });
  });
});

describe('renderBigClock', () => {
  const render = (options) => renderBigClock({ ...TIMER, width: 80, height: 24, ...options });
  const plain = (lines) => lines.map(stripVTControlCharacters);
  // The five rows of the digits, without the margin.
  const digitsOf = (total, elapsed = 0) => {
    const lines = plain(render({ total, elapsed })).slice(-7, -2);
    const margin = Math.min(...lines.map((line) => line.search(/█/)));
    return lines.map((line) => line.slice(margin));
  };

  it('shows the time left', () => {
    assert.deepStrictEqual(digitsOf(1500, 450), [
      '  ██    ██████      ██████  ██████',
      '████        ██  ██      ██  ██  ██',
      '  ██        ██      ██████  ██  ██',
      '  ██        ██  ██      ██  ██  ██',
      '██████      ██      ██████  ██████',
    ]);
  });

  it('draws every digit differently', () => {
    const shapes = Array.from({ length: 10 }, (_, digit) => digitsOf(digit).map((line) => line.slice(-6)).join('\n'));
    assert.strictEqual(new Set(shapes).size, 10);
  });

  it('has room for 3-digit minutes', () => {
    const width = Math.max(...digitsOf(7200).map(textWidth));
    assert.strictEqual(width, 42);
    assert.strictEqual(render({ total: 7200, elapsed: 0, width: 41 }), null);
    assert.ok(render({ total: 7200, elapsed: 0, width: 42 }));
  });

  it('centers everything', () => {
    const lines = plain(render({ label: 'Work 1/4', task: 'email', width: 100, height: 25 }));
    // 9 lines, with 8 empty ones above.
    assert.strictEqual(lines.length, 17);
    assert.ok(lines.slice(0, 8).every((line) => line === ''));
    assert.strictEqual(lines[8], `${' '.repeat(42)}Work 1/4  email`);
    assert.match(lines[16], /^ {10}07:30 \[=+ +\] 25:00 {2}17:30 left, ends .*32/);
  });

  it('shows that it is paused', () => assert.match(plain(render({ paused: true })).at(-1), /paused$/));

  it('never gets wider or taller than the terminal', (t) => {
    enableColors(t);
    let fitted = 0;
    for (const task of [undefined, '日本語の長いタスクの名前です🍅🍅🍅🍅🍅🍅', 'a\x1b[2J\nb']) {
      for (const bar of ['= ', '👩‍💻·', '🍅🔥🌱']) {
        for (let width = 0; width <= 90; width += 3) {
          for (const height of [1, 7, 9, 30]) {
            const lines = render({ task, bar, width, height, color: 'rainbow,gray' });
            if (lines) {
              fitted++;
              assert.ok(lines.length <= height);
              assert.ok(plain(lines).every((line) => textWidth(line) <= width), `${width}x${height}`);
            }
          }
        }
      }
    }
    assert.ok(fitted > 0);
  });

  it('returns null in a tiny terminal', () => {
    assert.strictEqual(render({ width: 10 }), null);
    assert.strictEqual(render({ height: 6 }), null);
    assert.ok(render({ height: 7 }));
    assert.strictEqual(render({ height: 8, task: 'email' }), null);
  });
});

describe('screen', () => {
  const ENTER = '\x1b[?1049h\x1b[?25l';
  const LEAVE = '\x1b[?25h\x1b[?1049l';
  const LINE = '\r00:00 [';

  // Runs the script in its own process, with an error output that says it is a terminal.
  const run = (script, { columns = 80, rows = 24, term = 'xterm' } = {}) => {
    const result = spawnSync(process.execPath, ['-e', `
      Object.assign(process.stderr, { isTTY: true, columns: ${columns}, rows: ${rows} });
      const screen = require('./helpers/screen');
      const timer = { elapsed: 0, total: 1500, paused: false, endsAt: new Date() };
      const draw = (options) => screen.draw(timer, { color: 'red', bar: '= ', big: true, ...options });
      ${script}
    `], { cwd: path.join(__dirname, '..'), encoding: 'utf8', env: { ...process.env, TERM: term, NO_COLOR: undefined, FORCE_COLOR: '0' } });
    return { ...result, output: result.stderr };
  };
  const count = (output, text) => output.split(text).length - 1;

  it('stays the same in normal mode', () => {
    const { output } = run('draw({ big: false }); screen.endLine();');
    assert.match(stripVTControlCharacters(output), /^\r00:00 \[ +\] 25:00 {2}25:00 left, ends [^\n]+\n$/);
    assert.match(output, /\x1b\[K\x1b\]0;25:00 Pomodoro\x07\n\x1b\]0;\x07$/);
    assert.strictEqual(count(output, '\x1b[?'), 0);
  });

  it('opens the big clock once and closes it at the end', () => {
    const { output } = run('draw(); draw(); screen.endLine();');
    assert.ok(output.startsWith(`${ENTER}\x1b[H`));
    assert.strictEqual(count(output, ENTER), 1);
    assert.strictEqual(count(output, LEAVE), 1);
    assert.strictEqual(count(output, '\x1b[2J'), 0);
    assert.match(output, /█/);
    // The last state stays visible on the normal screen.
    assert.ok(output.split(LEAVE)[1].startsWith(LINE));
  });

  it('stays open between the timers of a cycle', () => {
    const { output } = run('draw(); screen.endLine({ keepBig: true }); draw(); screen.endLine();');
    assert.strictEqual(count(output, ENTER), 1);
    assert.strictEqual(count(output, LEAVE), 1);
  });

  it('restores the terminal however the app ends', () => {
    for (const end of ['', 'process.exit(3);', 'throw new Error("oops");']) {
      const { output } = run(`draw(); ${end}`);
      assert.strictEqual(count(output, LEAVE), 1, end);
    }
  });

  it('restores the terminal after a signal', { skip: process.platform === 'win32' }, () => {
    for (const signal of ['SIGTERM', 'SIGHUP']) {
      const result = run(`draw(); setInterval(() => {}, 1000); process.kill(process.pid, '${signal}');`);
      assert.strictEqual(count(result.output, LEAVE), 1);
      assert.strictEqual(result.signal, signal);
    }
  });

  it('gives the normal screen back while suspended', () => {
    const { output } = run(`
      draw(); screen.suspend(); draw(); process.stderr.write('SUSPENDED'); draw(); screen.resume(); draw(); screen.endLine();
    `);
    const [before, after] = output.split('SUSPENDED');
    assert.strictEqual(count(before, LEAVE), 1);
    assert.strictEqual(count(before, ENTER), 1);
    assert.strictEqual(count(after, ENTER), 1);
    assert.strictEqual(count(after, LEAVE), 1);
  });

  it('follows the size of the terminal, down to the normal line', () => {
    const { output } = run('draw(); process.stderr.columns = 30; draw(); process.stderr.columns = 80; draw();');
    const [, big, small, bigAgain] = output.split('\x1b[H');
    assert.match(big, /█/);
    assert.match(small, /^00:00 \[ +\] 25:00\x1b\[K\x1b\[J/);
    assert.match(bigAgain, /█/);
  });

  it('uses the normal line in a terminal without cursor control', () => {
    assert.ok(run('draw(); screen.endLine();', { term: 'dumb' }).output.startsWith(LINE));
  });
});
