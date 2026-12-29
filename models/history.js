/**
 * Finished work sessions, stored as one JSON record per line
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_FILE = () => path.join(os.homedir(), '.pomodoro-history.jsonl');

const readFile = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      return '';
    }
    throw err;
  }
};

const addSession = ({ end, minutes, task }, file = DEFAULT_FILE()) => {
  const record = JSON.stringify({ end: end.toISOString(), minutes, task: task || undefined });
  const content = readFile(file);
  // An interrupted write can leave a partial last line, which would spoil this record too.
  const separator = content && !content.endsWith('\n') ? '\n' : '';

  // One call per record, so two running timers cannot interleave a line.
  fs.appendFileSync(file, `${separator}${record}\n`, { mode: 0o600 });
};

const parseSession = (line) => {
  let record;
  try {
    record = JSON.parse(line);
  } catch (err) {
    return null;
  }

  const { end, minutes, task } = record || {};
  const date = new Date(end);
  const valid = typeof end === 'string' && !Number.isNaN(date.getTime())
    && Number.isFinite(minutes) && minutes > 0
    && (task === undefined || typeof task === 'string');

  return valid ? { end: date, minutes, task } : null;
};

const readSessions = (file = DEFAULT_FILE()) => {
  const lines = readFile(file).split('\n').filter((line) => line.trim());
  const sessions = lines.map(parseSession).filter(Boolean);

  return { sessions, skipped: lines.length - sessions.length };
};

// Local midnight, some days earlier. Subtracting 24h would be wrong when the clocks change.
const startOfDay = (date, daysBefore = 0) => (
  new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysBefore)
);

const daysSinceMonday = (date) => (date.getDay() + 6) % 7;

/**
 * Finished sessions of the last `days` local days, today included, oldest first.
 */
const countByDay = (sessions, now, days) => {
  const counts = new Map();
  sessions.filter(({ end }) => end <= now).forEach(({ end }) => {
    const day = startOfDay(end).getTime();
    counts.set(day, (counts.get(day) || 0) + 1);
  });

  return Array.from({ length: days }, (_, index) => {
    const date = startOfDay(now, days - 1 - index);
    return { date, count: counts.get(date.getTime()) || 0 };
  });
};

const countToday = (sessions, now = new Date()) => countByDay(sessions, now, 1)[0].count;

const sum = (sessions) => ({
  count: sessions.length,
  minutes: sessions.reduce((total, { minutes }) => total + minutes, 0),
});

const getStreak = (sessions, now) => {
  const days = new Set(sessions.map(({ end }) => startOfDay(end).getTime()));
  const hasSession = (daysBefore) => days.has(startOfDay(now, daysBefore).getTime());

  // Today is not over yet, so an empty today does not end the streak.
  const first = hasSession(0) ? 0 : 1;
  let streak = 0;
  while (hasSession(first + streak)) {
    streak += 1;
  }
  return streak;
};

const groupByTask = (sessions) => {
  const tasks = new Map();
  sessions.filter(({ task }) => task).forEach((session) => {
    tasks.set(session.task, [...(tasks.get(session.task) || []), session]);
  });

  return [...tasks]
    .map(([task, taskSessions]) => ({ task, ...sum(taskSessions) }))
    .sort((a, b) => b.minutes - a.minutes || a.task.localeCompare(b.task));
};

const getStats = (sessions, now = new Date()) => {
  const past = sessions.filter(({ end }) => end <= now);
  const since = (start) => past.filter(({ end }) => end >= start);

  const daysSinceMonday = (now.getDay() + 6) % 7;
  const week = since(startOfDay(now, daysSinceMonday));

  return {
    today: sum(since(startOfDay(now))),
    week: sum(week),
    total: sum(sessions),
    streak: getStreak(past, now),
    tasks: groupByTask(week),
  };
};

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const formatMinutes = (minutes) => {
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;

  return [hours && `${hours}h`, (rest || !hours) && `${rest}m`].filter(Boolean).join(' ');
};

// Pads every column but the last to its longest cell.
const alignColumns = (rows) => {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)));

  return rows.map((row) => (
    row.map((cell, column) => (column < row.length - 1 ? cell.padEnd(widths[column]) : cell)).join('  ')
  ));
};

const formatStats = ({ today, week, total, streak, tasks }) => {
  if (total.count === 0) {
    return 'No finished pomodoros yet.';
  }

  const totalRow = (label, { count, minutes }) => [label, plural(count, 'pomodoro'), formatMinutes(minutes)];
  const lines = alignColumns([
    totalRow('Today', today),
    totalRow('This week', week),
    totalRow('Total', total),
  ]);
  lines.push(`${'Streak'.padEnd('This week'.length)}  ${plural(streak, 'day')}`);

  if (tasks.length > 0) {
    const rows = tasks.map(({ task, count, minutes }) => [
      // The file could contain anything, including terminal escape sequences.
      task.replace(/\p{Cc}/gu, ''),
      String(count),
      formatMinutes(minutes),
    ]);
    lines.push('', 'This week by task', ...alignColumns(rows).map((line) => `  ${line}`));
  }

  return lines.join('\n');
};

module.exports = {
  DEFAULT_FILE,
  addSession,
  readSessions,
  countByDay,
  countToday,
  daysSinceMonday,
  getStats,
  formatStats,
  plural,
};
