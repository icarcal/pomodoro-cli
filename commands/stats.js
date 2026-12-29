const colors = require('colors/safe');
const { DEFAULT_FILE, readSessions, getStats, formatStats } = require('../models/history');
const { renderWeek, renderYear, renderCsv } = require('../helpers/charts');

const printCsv = (sessions) => {
  process.stdout.on('error', (err) => {
    // The reader closed the pipe early, as `head` does. Windows can report that as EOF.
    if (!['EPIPE', 'EOF'].includes(err.code)) {
      console.error(`Could not write the CSV: ${err.message}`);
      process.exitCode = 1;
    }
  });
  // Without the byte order mark, Excel misreads accents and emoji.
  process.stdout.write(`\uFEFF${renderCsv(sessions)}`);
};

const formatView = (sessions, { year, goal }) => {
  const now = new Date();
  // Writing in the last column makes some terminals wrap.
  const width = (process.stdout.columns || 80) - 1;
  const stats = formatStats(getStats(sessions, now));

  if (sessions.length === 0) {
    return stats;
  }
  return year
    ? renderYear(sessions, { now, width })
    : `${stats}\n\n${renderWeek(sessions, { now, width, goal })}`;
};

// By default the library does not check whether stdout is a terminal, so a pipe would get color codes.
const checkColors = () => {
  if (!colors.supportsColor(process.stdout)) {
    colors.disable();
  }
};

const showStats = ({ csv = false, year = false, goal } = {}) => {
  try {
    const { sessions, skipped } = readSessions();

    if (csv) {
      printCsv(sessions);
    } else {
      checkColors();
      console.log(formatView(sessions, { year, goal }));
    }
    if (skipped > 0) {
      console.error(`\nIgnored ${skipped} invalid line(s) in ${DEFAULT_FILE()}`);
    }
  } catch (err) {
    console.error(`Could not read the history: ${err.message}`);
    process.exitCode = 1;
  }
};

module.exports = showStats;
