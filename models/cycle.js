const { getPomodoro } = require('./pomodoro');

/**
 * Endless sequence of work and breaks, with a long break after every `rounds` work sessions.
 */
function* createCycle({ rounds, timer, minutes = {} }) {
  while (true) {
    for (let round = 1; round <= rounds; round += 1) {
      const work = getPomodoro('work', timer || minutes.work);
      yield Object.assign(work, { label: `${work.label} ${round}/${rounds}` });
      const breakType = round === rounds ? 'longBreak' : 'shortBreak';
      yield getPomodoro(breakType, minutes[breakType]);
    }
  }
}

module.exports = createCycle;
