const colors = require('colors/safe');
const { countByDay, daysSinceMonday, plural } = require('../models/history');

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const MAX_BAR = 30;
const WEEKS = 53;
const ROW_LABELS = ['Mon ', '    ', 'Wed ', '    ', 'Fri ', '    ', '    '];

// The characters differ too, so the levels are clear without colors.
const LEVELS = [
  () => colors.gray('·'),
  () => colors.dim(colors.green('░')),
  () => colors.green('▒'),
  () => colors.brightGreen('▓'),
  () => colors.bold(colors.brightGreen('█')),
];

const busiest = (days) => Math.max(...days.map(({ count }) => count));

/**
 * Renders one bar per day for the last 7 days, such as "Today  ██████ 5  goal 5/8".
 */
const renderWeek = (sessions, { now, width, goal }) => {
  const days = countByDay(sessions, now, 7);
  const max = busiest(days);

  const rows = days.map(({ date, count }, index) => {
    const isToday = index === days.length - 1;
    const label = isToday ? 'Today' : WEEKDAYS[date.getDay()];
    const goalText = isToday && goal ? `  goal ${count}/${goal}${count >= goal ? ' ✔' : ''}` : '';
    return { label: label.padEnd(7), count, end: `${count}${goalText}` };
  });

  // All bars share one scale, so the longest text decides how much room is left.
  const room = width - Math.max(...rows.map(({ label, end }) => label.length + 1 + end.length));
  const columns = Math.max(1, Math.min(MAX_BAR, room));

  return rows.map(({ label, count, end }) => {
    const bar = count > 0 ? `${'█'.repeat(Math.max(1, Math.round((count / max) * columns)))} ` : '';
    return `${label}${bar}${end}`;
  }).join('\n');
};

/**
 * Names each month above the first week that starts in it.
 */
const renderMonths = (weeks, columns) => {
  const starts = weeks
    .map(([{ date }], column) => ({ month: date.getMonth(), column }))
    .filter(({ month, column }) => column === 0 || month !== weeks[column - 1][0].date.getMonth());

  return starts.reduce((line, { month, column }, index) => {
    const next = starts[index + 1];
    const fits = column + 3 <= columns && (!next || next.column - column > 3);
    return fits ? line.padEnd(column) + MONTHS[month] : line;
  }, '');
};

/**
 * Renders a heatmap of the last 53 weeks, or of the most recent ones that fit in `width`.
 */
const renderYear = (sessions, { now, width }) => {
  const days = countByDay(sessions, now, (WEEKS - 1) * 7 + daysSinceMonday(now) + 1);
  const max = busiest(days);
  const total = days.reduce((sum, { count }) => sum + count, 0);
  const columns = Math.max(1, width - ROW_LABELS[0].length);

  const weeks = Array.from({ length: WEEKS }, (_, week) => days.slice(week * 7, (week + 1) * 7)).slice(-columns);
  const renderDay = ({ count }) => LEVELS[count && Math.ceil((count / max) * 4)]();

  return [
    `    ${renderMonths(weeks, columns)}`,
    // Only the current week can be short, so its missing days need no padding.
    ...ROW_LABELS.map((label, row) => label + weeks.map((week) => (week[row] ? renderDay(week[row]) : '')).join('')),
    '',
    `Less ${LEVELS.map((level) => level()).join(' ')} More`,
    `${plural(total, 'pomodoro')} in the last year`,
  ].join('\n');
};

const csvField = (text) => {
  // Spreadsheets would run a task that looks like a formula.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

const renderCsv = (sessions) => {
  const rows = sessions
    .toSorted((a, b) => a.end - b.end)
    .map(({ end, minutes, task }) => `${end.toISOString()},${minutes},${csvField(task || '')}`);

  return `${['end,minutes,task', ...rows].join('\n')}\n`;
};

module.exports = { renderWeek, renderYear, renderCsv };
