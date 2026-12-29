const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  DEFAULT_FILE, addSession, readSessions, countByDay, countToday, getStats, formatStats,
} = require('../models/history');

// Months are 1-based here, unlike in the Date constructor.
const at = (year, month, day, hour = 12, minute = 0) => new Date(year, month - 1, day, hour, minute);
const session = (end, minutes = 25, task = undefined) => ({ end, minutes, task });

describe('history file', () => {
  let dir;
  let file;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-history-'));
    file = path.join(dir, 'history.jsonl');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('defaults to a file in the home directory, looked up at call time', (t) => {
    t.mock.method(os, 'homedir', () => dir);
    assert.equal(DEFAULT_FILE(), path.join(dir, '.pomodoro-history.jsonl'));

    addSession(session(at(2026, 3, 4)));
    assert.ok(fs.existsSync(path.join(dir, '.pomodoro-history.jsonl')));
    assert.equal(readSessions().sessions.length, 1);
  });

  test('writes one JSON line per session and reads it back', () => {
    const end = at(2026, 3, 4, 10, 30);
    addSession({ end, minutes: 25, task: 'write "report"\nnow' }, file);
    addSession({ end, minutes: 50, task: '' }, file);

    assert.equal(fs.readFileSync(file, 'utf8'), [
      `{"end":"${end.toISOString()}","minutes":25,"task":"write \\"report\\"\\nnow"}\n`,
      `{"end":"${end.toISOString()}","minutes":50}\n`,
    ].join(''));
    assert.deepEqual(readSessions(file), {
      sessions: [session(end, 25, 'write "report"\nnow'), session(end, 50)],
      skipped: 0,
    });
  });

  test('appends each session with a single write', (t) => {
    fs.writeFileSync(file, '{"end":');
    const append = t.mock.method(fs, 'appendFileSync');
    addSession(session(at(2026, 3, 4)), file);
    assert.equal(append.mock.callCount(), 1);
  });

  test('starts a new line after an interrupted write', () => {
    fs.writeFileSync(file, '{"end":"2026-');
    addSession(session(at(2026, 3, 4)), file);
    addSession(session(at(2026, 3, 5)), file);

    const { sessions, skipped } = readSessions(file);
    assert.deepEqual(sessions, [session(at(2026, 3, 4)), session(at(2026, 3, 5))]);
    assert.equal(skipped, 1);
  });

  test('creates a file that only the user can read', { skip: process.platform === 'win32' }, () => {
    addSession(session(at(2026, 3, 4)), file);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  });

  test('has no sessions when the file is missing', () => {
    assert.deepEqual(readSessions(file), { sessions: [], skipped: 0 });
  });

  test('skips and counts invalid records, and ignores blank lines', () => {
    const end = at(2026, 3, 4).toISOString();
    const invalid = [
      'not json',
      'null',
      '42',
      '[]',
      '{"minutes":25}',
      '{"end":"nonsense","minutes":25}',
      '{"end":0,"minutes":25}',
      `{"end":"${end}"}`,
      `{"end":"${end}","minutes":0}`,
      `{"end":"${end}","minutes":-5}`,
      `{"end":"${end}","minutes":"25"}`,
      `{"end":"${end}","minutes":1e999}`,
      `{"end":"${end}","minutes":25,"task":7}`,
      `{"end":"${end}","minutes":25,"task":null}`,
    ];
    const valid = `{"end":"${end}","minutes":25}`;
    fs.writeFileSync(file, ['', valid, ...invalid, '   ', `${valid}\r`, ''].join('\n'));

    const { sessions, skipped } = readSessions(file);
    assert.equal(sessions.length, 2);
    assert.equal(skipped, invalid.length);
  });

  test('throws other I/O errors', () => {
    assert.throws(() => readSessions(dir));
    assert.throws(() => addSession(session(at(2026, 3, 4)), dir));
    assert.throws(() => addSession(session(at(2026, 3, 4)), path.join(dir, 'missing', 'file')), { code: 'ENOENT' });
  });
});

describe('getStats', () => {
  const now = at(2026, 3, 4, 15); // a Wednesday

  test('is all zeros without sessions', () => {
    const none = { count: 0, minutes: 0 };
    assert.deepEqual(getStats([], now), { today: none, week: none, total: none, streak: 0, tasks: [] });
  });

  test('uses local days and weeks that start on Monday', () => {
    const stats = getStats([
      session(at(2026, 3, 1, 23, 59), 1), // Sunday
      session(at(2026, 3, 2, 0, 0), 10), // Monday
      session(at(2026, 3, 3, 23, 59), 100),
      session(at(2026, 3, 4, 0, 0), 1000),
      session(now, 10000),
    ], now);

    assert.deepEqual(stats.today, { count: 2, minutes: 11000 });
    assert.deepEqual(stats.week, { count: 4, minutes: 11110 });
    assert.deepEqual(stats.total, { count: 5, minutes: 11111 });
  });

  test('on Sunday, the week started six days earlier', () => {
    const sessions = [session(at(2026, 3, 1)), session(at(2026, 3, 2))];
    assert.equal(getStats(sessions, at(2026, 3, 8)).week.count, 1);
  });

  test('counts the streak up to today, in any order', () => {
    const sessions = [at(2026, 3, 4), at(2026, 3, 2), at(2026, 3, 3), at(2026, 3, 3, 9), at(2026, 2, 28)];
    assert.equal(getStats(sessions.map((end) => session(end)), now).streak, 3);
  });

  test('keeps a streak that ended yesterday, but not an older one', () => {
    const sessions = [session(at(2026, 3, 2)), session(at(2026, 3, 3))];
    assert.equal(getStats(sessions, now).streak, 2);
    assert.equal(getStats(sessions, at(2026, 3, 5)).streak, 0);
  });

  test('counts future sessions in the total only', () => {
    const stats = getStats([session(at(2026, 3, 4, 16), 25, 'later'), session(at(2026, 3, 5), 25, 'later')], now);
    assert.equal(stats.today.count, 0);
    assert.equal(stats.week.count, 0);
    assert.equal(stats.total.count, 2);
    assert.equal(stats.streak, 0);
    assert.deepEqual(stats.tasks, []);
  });

  test('groups this week by task, longest first and then by name', () => {
    const stats = getStats([
      session(at(2026, 3, 2), 25, 'email'),
      session(at(2026, 3, 2), 25, 'calls'),
      session(at(2026, 3, 2), 25, '__proto__'),
      session(at(2026, 3, 3), 25, '__proto__'),
      session(at(2026, 3, 3), 90),
      session(at(2026, 3, 1), 90, 'last week'),
    ], now);

    assert.deepEqual(stats.tasks, [
      { task: '__proto__', count: 2, minutes: 50 },
      { task: 'calls', count: 1, minutes: 25 },
      { task: 'email', count: 1, minutes: 25 },
    ]);
  });

  describe('when the clocks change', () => {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    beforeEach(() => { process.env.TZ = 'America/New_York'; });
    afterEach(() => { process.env.TZ = timeZone; });

    test('handles the 23-hour day', () => {
      assert.equal(at(2026, 3, 9, 0) - at(2026, 3, 8, 0), 23 * 60 * 60 * 1000);
      const sessions = [session(at(2026, 3, 7)), session(at(2026, 3, 8)), session(at(2026, 3, 9, 0, 10))];
      assert.equal(getStats(sessions, at(2026, 3, 9, 0, 30)).streak, 3);
    });

    test('handles the 25-hour day', () => {
      assert.equal(at(2026, 11, 2, 0) - at(2026, 11, 1, 0), 25 * 60 * 60 * 1000);
      const lateSunday = at(2026, 11, 1, 23, 30);

      // The day before has no session, so counting Sunday twice would show.
      assert.equal(getStats([session(at(2026, 11, 1))], lateSunday).streak, 1);
      assert.equal(getStats([session(at(2026, 10, 31)), session(at(2026, 11, 1))], lateSunday).streak, 2);

      const weekEdges = [session(at(2026, 10, 25, 23, 50)), session(at(2026, 10, 26, 0, 10))];
      assert.equal(getStats(weekEdges, lateSunday).week.count, 1);
    });
  });
});

describe('countByDay', () => {
  const now = at(2026, 3, 2, 15);

  test('counts local days, oldest first, without the future', () => {
    const sessions = [
      at(2026, 3, 2, 0), now, at(2026, 3, 2, 16), at(2026, 3, 3),
      at(2026, 3, 1, 23, 59), at(2026, 2, 28, 0), at(2026, 2, 27, 23, 59),
    ].map((end) => session(end));

    assert.deepEqual(countByDay(sessions, now, 3), [
      { date: at(2026, 2, 28, 0), count: 1 },
      { date: at(2026, 3, 1, 0), count: 1 },
      { date: at(2026, 3, 2, 0), count: 2 },
    ]);
    assert.equal(countToday(sessions, now), 2);
  });

  test('countToday uses the current time by default', () => {
    assert.equal(countToday([]), 0);
    assert.equal(countToday([session(new Date())]), 1);
  });

  describe('when the clocks change', () => {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    beforeEach(() => { process.env.TZ = 'America/New_York'; });
    afterEach(() => { process.env.TZ = timeZone; });

    test('has each day once', () => {
      [[2026, 3, 10], [2026, 11, 3]].forEach(([year, month, day]) => {
        const dates = [3, 2, 1, 0].map((before) => at(year, month, day - before, 0));
        const sessions = dates.flatMap((date) => [
          session(date),
          session(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 30)),
        ]);
        const counts = countByDay(sessions, at(year, month, day, 23, 45), 4);
        assert.deepEqual(counts, dates.map((date) => ({ date, count: 2 })));
      });
    });
  });
});

describe('formatStats', () => {
  const stats = {
    today: { count: 3, minutes: 75 },
    week: { count: 12, minutes: 300 },
    total: { count: 80, minutes: 2000 },
    streak: 4,
    tasks: [
      { task: 'write report', count: 5, minutes: 125 },
      { task: 'email', count: 1, minutes: 25 },
    ],
  };

  test('aligns the totals and tasks', () => {
    assert.equal(formatStats(stats), [
      'Today      3 pomodoros   1h 15m',
      'This week  12 pomodoros  5h',
      'Total      80 pomodoros  33h 20m',
      'Streak     4 days',
      '',
      'This week by task',
      '  write report  5  2h 5m',
      '  email         1  25m',
    ].join('\n'));
  });

  test('uses singular forms, shows zero minutes and omits an empty task section', () => {
    const one = { count: 1, minutes: 25 };
    assert.equal(formatStats({ today: { count: 0, minutes: 0 }, week: one, total: one, streak: 1, tasks: [] }), [
      'Today      0 pomodoros  0m',
      'This week  1 pomodoro   25m',
      'Total      1 pomodoro   25m',
      'Streak     1 day',
    ].join('\n'));
  });

  test('rounds to whole minutes without ever showing 60m', () => {
    const today = { count: 1, minutes: 59.6 };
    assert.match(formatStats({ ...stats, today }), /^Today +1 pomodoro +1h\n/);
  });

  test('has a message for an empty history', () => {
    assert.equal(formatStats(getStats([])), 'No finished pomodoros yet.');
  });

  test('strips control characters from task names', () => {
    const tasks = [{ task: '\u001b[31mred\u0007\r\n\u007f\u009b é', count: 1, minutes: 25 }];
    assert.ok(formatStats({ ...stats, tasks }).endsWith('\n  [31mred é  1  25m'));
  });
});
