const createCycle = require('../models/cycle');
const { addSession } = require('../models/history');
const { choosePomodoro } = require('../models/pomodoro');
const Timer = require('../models/timer');
const listenForKeys = require('../helpers/keys');
const notify = require('../helpers/notification');
const { runCommand, waitForCommands } = require('../helpers/command');
const screen = require('../helpers/screen');

// Breaks are not saved in the history.
const FOCUS_TYPES = ['work', 'timer'];

const saveSession = ({ minutes }, task) => {
  try {
    addSession({ end: new Date(), minutes, task });
  } catch (err) {
    console.error(`Could not save the session: ${err.message}`);
  }
};

const start = (options) => {
  const sessions = options.cycle
    ? createCycle(options)
    : [choosePomodoro(options)];

  let current;
  let quitting = false;

  const commandDetails = ({ type, minutes }) => ({ type, minutes, task: options.addTask });

  /**
   * Runs one timer. The promise resolves to true when time is up, or false when it is skipped.
   */
  const run = (pomodoro) => new Promise((resolve) => {
    const timer = new Timer(pomodoro.minutes * 60);
    const view = {
      label: options.cycle && pomodoro.label,
      task: options.addTask,
      color: options.progressColor,
      bar: options.bar,
    };
    const draw = () => screen.draw(timer, view);
    const stop = () => {
      clearInterval(interval);
      screen.endLine();
    };
    const end = (finished) => {
      stop();
      resolve(finished);
    };
    const interval = setInterval(() => {
      draw();
      if (timer.done) {
        end(true);
      }
    }, 250);

    current = {
      pomodoro,
      stop,
      skip: () => end(false),
      togglePause: () => {
        timer.togglePause();
        draw();
      },
    };
    draw();
  });

  const quit = async (exitCode) => {
    quitting = true;
    stopListening();
    current.stop();
    if (options.interruptCommand) {
      await runCommand(options.interruptCommand, commandDetails(current.pomodoro));
    }
    await waitForCommands();
    process.exit(exitCode);
  };

  // 130 is the exit code for SIGINT.
  const onInterrupt = () => quit(130);
  process.on('SIGINT', onInterrupt);

  const stopKeys = listenForKeys({
    space: () => current.togglePause(),
    s: () => current.skip(),
    q: () => quit(0),
  });

  // From here on, Ctrl+C exits right away.
  const stopListening = () => {
    process.removeListener('SIGINT', onInterrupt);
    if (stopKeys) {
      stopKeys();
    }
  };

  const main = async () => {
    let notified;

    if (stopKeys) {
      screen.print('space: pause   s: skip   q: quit');
    }
    for (const pomodoro of sessions) {
      if (options.startCommand) {
        runCommand(options.startCommand, commandDetails(pomodoro));
      }
      const finished = await run(pomodoro);

      if (quitting) {
        return;
      }

      if (options.endCommand) {
        runCommand(options.endCommand, commandDetails(pomodoro));
      }
      if (finished) {
        if (options.history && FOCUS_TYPES.includes(pomodoro.type)) {
          saveSession(pomodoro, options.addTask);
        }
        // Not awaited here, so that in a cycle the next timer starts right away.
        notified = notify(pomodoro, options);
      }
    }
    stopListening();
    await Promise.all([notified, waitForCommands()]);
    process.exit(0);
  };

  return main();
};

module.exports = start;
