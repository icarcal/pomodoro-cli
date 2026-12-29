const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { stripVTControlCharacters } = require('node:util');
const colors = require('colors/safe');
const { renderWeek, renderYear, renderCsv } = require('../helpers/charts');
const { ROOT } = require('./support/cli');

// Months are 1-based here, unlike in the Date constructor.
const at = (year, month, day, hour = 12) => new Date(year, month - 1, day, hour);
const session = (end, minutes = 25, task = undefined) => ({ end, minutes, task });
const times = (count, end) => Array.from({ length: count }, () => session(end));

const now = at(2026, 3, 4, 15); // a Wednesday
const { enabled } = colors;
beforeEach(() => colors.disable());
afterEach(() => { colors.enabled = enabled; });

describe('renderWeek', () => {
  const sessions = [
    ...times(9, at(2026, 2, 25)), // too old
    ...times(1, at(2026, 2, 26)),
    ...times(6, at(2026, 3, 2)),
    ...times(3, at(2026, 3, 4)),
  ];

  test('shows the last 7 days, scaled to the busiest one', () => {
    assert.equal(renderWeek(sessions, { now, width: 79 }), [
      `Thu    ${'█'.repeat(5)} 1`,
      'Fri    0',
      'Sat    0',
      'Sun    0',
      `Mon    ${'█'.repeat(30)} 6`,
      'Tue    0',
      `Today  ${'█'.repeat(15)} 3`,
    ].join('\n'));
  });

  test('shows the goal next to today only', () => {
    const lines = (goal) => renderWeek(sessions, { now, width: 79, goal }).split('\n');
    assert.match(lines(8).at(-1), /█ 3 {2}goal 3\/8$/);
    assert.match(lines(3).at(-1), /█ 3 {2}goal 3\/3 ✔$/);
    assert.match(lines(2).at(-1), /█ 3 {2}goal 3\/2 ✔$/);
    assert.doesNotMatch(lines(2).slice(0, -1).join('\n'), /goal/);
    assert.ok(renderWeek(times(1, at(2026, 3, 3)), { now, width: 79, goal: 8 }).endsWith('\nToday  0  goal 0/8'));
  });

  test('keeps a visible bar for small counts, and works without recent sessions', () => {
    const uneven = [...times(200, at(2026, 3, 3)), ...times(1, at(2026, 3, 4))];
    assert.ok(renderWeek(uneven, { now, width: 79 }).endsWith('\nToday  █ 1'));
    assert.ok(!renderWeek(times(1, at(2025, 1, 1)), { now, width: 79 }).includes('█'));
  });

  test('fits a narrow terminal', () => {
    const lines = renderWeek(sessions, { now, width: 30, goal: 8 }).split('\n');
    assert.ok(lines.every((line) => line.length <= 30));
    assert.equal(lines[4], `Mon    ${'█'.repeat(11)} 6`);
  });
});

describe('renderYear', () => {
  const rows = (sessions, options) => renderYear(sessions, { now, width: 79, ...options }).split('\n');

  test('has a column per week and a row per weekday, up to today', () => {
    const lines = rows([
      ...times(9, at(2025, 3, 2)), // the day before the first column
      ...times(1, at(2025, 3, 3)),
      ...times(4, at(2026, 3, 1)),
      ...times(2, at(2026, 3, 2)),
      ...times(3, at(2026, 3, 4)),
      session(at(2026, 3, 4, 16)), // later today
    ]);

    assert.deepEqual(lines, [
      '    Mar  Apr May Jun  Jul Aug Sep  Oct Nov Dec  Jan Feb Mar',
      `Mon ░${'·'.repeat(51)}▒`,
      `    ${'·'.repeat(53)}`,
      `Wed ${'·'.repeat(52)}▓`,
      `    ${'·'.repeat(52)}`,
      `Fri ${'·'.repeat(52)}`,
      `    ${'·'.repeat(52)}`,
      `    ${'·'.repeat(51)}█`,
      '',
      'Less · ░ ▒ ▓ █ More',
      '10 pomodoros in the last year',
    ]);
  });

  test('shows only the latest weeks in a narrow terminal, but counts the whole year', () => {
    const lines = rows([session(at(2025, 6, 2)), session(at(2026, 3, 2))], { width: 30 });
    assert.equal(lines[1], `Mon ${'·'.repeat(25)}█`);
    assert.ok(lines.every((line) => line.length <= 30));
    assert.equal(lines.at(-1), '2 pomodoros in the last year');
    assert.equal(rows([session(now)], { width: 1 })[3], 'Wed █');
  });

  test('never overlaps or cuts month names, on any day and width', () => {
    for (let day = 0; day < 400; day += 1) {
      const lines = rows([], { now: at(2026, 1, 1 + day), width: 30 + (day % 50) });
      assert.match(lines[0], /^ {4,}[A-Z][a-z]{2}( +[A-Z][a-z]{2})*$/);
      assert.ok(lines.slice(0, 8).every((line) => line.length <= 30 + (day % 50)));
    }
  });

  test('colors the levels without changing the text', () => {
    const sessions = [...times(1, at(2026, 3, 3)), ...times(4, now)];
    const plain = renderYear(sessions, { now, width: 79 });
    colors.enable();
    const colored = renderYear(sessions, { now, width: 79 });

    assert.ok(colored.includes(colors.bold(colors.brightGreen('█'))));
    assert.equal(stripVTControlCharacters(colored), plain);
  });
});

describe('renderCsv', () => {
  test('has only a header without sessions', () => {
    assert.equal(renderCsv([]), 'end,minutes,task\n');
  });

  test('sorts by time and quotes only when needed', () => {
    const sessions = [
      session(new Date('2026-03-04T10:00:00Z'), 25, 'say "hi", ok\nbye'),
      session(new Date('2026-03-03T10:00:00Z'), 12.5, 'report'),
      session(new Date('2026-03-02T10:00:00Z')),
    ];
    assert.equal(renderCsv(sessions), [
      'end,minutes,task',
      '2026-03-02T10:00:00.000Z,25,',
      '2026-03-03T10:00:00.000Z,12.5,report',
      '2026-03-04T10:00:00.000Z,25,"say ""hi"", ok\nbye"',
      '',
    ].join('\n'));
  });

  test('neutralises formulas and keeps other text as it is', () => {
    const field = (task) => renderCsv([session(now, 25, task)]).split(',25,')[1].slice(0, -1);
    ['=1+1', '+1', '-1', '@SUM(A1)', '\tx'].forEach((task) => assert.equal(field(task), `'${task}`));
    assert.equal(field('\r=1'), '"\'\r=1"');
    assert.equal(field('=A1,"x"'), '"\'=A1,""x"""');
    assert.equal(field('a=b \u001b é'), 'a=b \u001b é');
  });
});

describe('showStats', () => {
  let home;
  beforeEach(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-stats-')); });
  afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

  const record = (end, task) => `${JSON.stringify({ end: end.toISOString(), minutes: 25, task })}\n`;

  // In its own process, because it writes to stdout and reads the home directory.
  const run = (options, history = '', onStart = () => {}) => new Promise((resolve, reject) => {
    fs.writeFileSync(path.join(home, '.pomodoro-history.jsonl'), history);
    const env = { ...process.env, HOME: home, USERPROFILE: home };
    delete env.FORCE_COLOR;
    const script = `require('./commands/stats')(${JSON.stringify(options)})`;
    const child = spawn(process.execPath, ['-e', script], { cwd: ROOT, env, timeout: 30000 });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (data) => { stdout += data; });
    child.stderr.on('data', (data) => { stderr += data; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    onStart(child);
  });

  test('shows the totals and the chart with the goal', async () => {
    const { code, stdout } = await run({ goal: 1 }, record(new Date()));
    assert.equal(code, 0);
    assert.match(stdout, /^Today .*\nThis week .*\nTotal .*\nStreak .*\n\n(\w{3} {4}0\n){6}Today {2}█{30} 1 {2}goal 1\/1 ✔\n$/);
  });

  test('shows the year, without color codes in a pipe', async () => {
    const { stdout } = await run({ year: true }, record(new Date()));
    assert.match(stdout, /\nMon ·{52}.*\n[^]*\n1 pomodoro in the last year\n$/);
  });

  test('shows no chart without sessions', async () => {
    assert.equal((await run({ goal: 8 })).stdout, 'No finished pomodoros yet.\n');
    assert.equal((await run({ year: true })).stdout, 'No finished pomodoros yet.\n');
  });

  test('prints only CSV on stdout and notes on stderr', async () => {
    const end = new Date();
    const { code, stdout, stderr } = await run({ csv: true }, `${record(end, 'a')}broken\n`);
    assert.equal(code, 0);
    assert.equal(stdout, `\uFEFFend,minutes,task\n${end.toISOString()},25,a\n`);
    assert.match(stderr, /Ignored 1 invalid line/);
  });

  test('stays quiet when the reader closes the pipe early', async () => {
    const history = record(new Date(), 'x'.repeat(100)).repeat(20000);
    const { code, stderr } = await run({ csv: true }, history, (child) => {
      child.stdout.once('data', () => child.stdout.destroy());
    });
    assert.equal(code, 0);
    assert.equal(stderr, '');
  });
});
