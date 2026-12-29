const { getPomodoro } = require('./pomodoro');

/**
 * Endless sequence of work and breaks, with a long break after every `rounds` work sessions.
 */
function* createCycle({ rounds, workMinutes }) {
  while (true) {
    for (let round = 1; round <= rounds; round += 1) {
      const work = getPomodoro('work', workMinutes);
      yield Object.assign(work, { label: `${work.label} ${round}/${rounds}` });
      yield getPomodoro(round === rounds ? 'longBreak' : 'shortBreak');
    }
  }
}

module.exports = createCycle;
