const pomodoroConfig = {
  work: { label: 'Work', minutes: 25, message: 'Go ahead, take a break, you earned it!', sound: 'work-done.wav' },
  shortBreak: { label: 'Short break', minutes: 5, message: 'Let\'s get back to work!', sound: 'break-over.wav' },
  longBreak: { label: 'Long break', minutes: 10, message: 'Let\'s get back to work! What you\'ve been doing?', sound: 'break-over.wav' },
  timer: { label: 'Timer', minutes: null, message: 'Time\'s up! What you\'re gonna do next?', sound: 'timer-done.wav' },
};

const getPomodoro = (type, minutes = pomodoroConfig[type].minutes) => (
  Object.assign({ type }, pomodoroConfig[type], { minutes })
);

/**
 * Chooses the timer for the command-line options. A specific time wins over the breaks.
 */
const choosePomodoro = ({ shortbreak, longbreak, timer, minutes = {} }) => {
  if (timer) {
    return getPomodoro('timer', timer);
  }
  let type = 'work';
  if (longbreak) {
    type = 'longBreak';
  } else if (shortbreak) {
    type = 'shortBreak';
  }
  return getPomodoro(type, minutes[type]);
};

module.exports = { pomodoroConfig, getPomodoro, choosePomodoro };
