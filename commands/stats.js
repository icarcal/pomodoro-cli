const { DEFAULT_FILE, readSessions, getStats, formatStats } = require('../models/history');

const showStats = () => {
  try {
    const { sessions, skipped } = readSessions();

    console.log(formatStats(getStats(sessions)));
    if (skipped > 0) {
      console.error(`\nIgnored ${skipped} invalid line(s) in ${DEFAULT_FILE()}`);
    }
  } catch (err) {
    console.error(`Could not read the history: ${err.message}`);
    process.exitCode = 1;
  }
};

module.exports = showStats;
