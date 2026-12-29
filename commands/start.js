const createIdeaPicker = require('../models/breakIdeas');
const createCycle = require('../models/cycle');
const { addSession, countToday, readSessions } = require('../models/history');
const { choosePomodoro } = require('../models/pomodoro');
const Timer = require('../models/timer');
const { cleanText } = require('../helpers/bar');
const { isForeground, listenForKeys } = require('../helpers/keys');
const notify = require('../helpers/notification');
const { keepServing } = require('../helpers/remote');
const { runCommand, waitForCommands } = require('../helpers/command');
const screen = require('../helpers/screen');

// Breaks are not saved in the history.
const FOCUS_TYPES = ['work', 'timer'];

const EXTRA_MINUTES = 5;
const KEYS = `space: pause   s: skip   +: ${EXTRA_MINUTES} more minutes   q: quit`;

const saveSession = ({ minutes }, task) => {
  try {
    addSession({ end: new Date(), minutes, task });
    return true;
  } catch (err) {
    screen.error(`Could not save the session: ${err.message}`);
    return false;
  }
};

const countFinishedToday = () => {
  try {
    return countToday(readSessions().sessions);
  } catch {
    // The user sees the problem when the next session is saved.
    return 0;
  }
};

const start = (options) => {
  const sessions = options.cycle
    ? createCycle(options)
    : [choosePomodoro(options)];

  const pickIdea = options.breakIdeas
    && createIdeaPicker(options.breakIdeas === true ? undefined : options.breakIdeas.map(cleanText));
  // A background job (`pomodoro-cli &`) must not take over the terminal.
  const big = options.big && isForeground();
  let current;
  // True from quitting, or from the end of the last timer, until the app exits.
  let closing = false;

  const commandDetails = ({ type, minutes }) => ({ type, minutes, task: options.addTask });

  /**
   * Runs one timer. The promise resolves to true when time is up, or false when it is skipped.
   */
  const run = (pomodoro, note) => new Promise((resolve) => {
    const timer = new Timer(pomodoro.minutes * 60);
    const view = {
      label: [
        options.cycle && pomodoro.label,
        options.goal && `${countFinishedToday()}/${options.goal} today`,
      ].filter(Boolean).join('  '),
      task: options.addTask,
      color: options.progressColor,
      bar: options.bar,
      big,
      note,
    };
    const draw = () => screen.draw(timer, view);
    const stop = (screenOptions) => {
      clearInterval(interval);
      screen.endLine(screenOptions);
    };
    const end = (finished) => {
      // In a cycle the next timer takes over the screen, unless it has to be confirmed first.
      stop({ keepBig: options.cycle && !(finished && options.confirm) });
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
      getProgress: () => ({ elapsed: timer.elapsed, total: timer.total, paused: timer.paused, waiting: false }),
      stop,
      skip: () => end(false),
      togglePause: () => {
        timer.togglePause();
        draw();
      },
      extend: () => {
        pomodoro.minutes += EXTRA_MINUTES;
        timer.extend(EXTRA_MINUTES * 60);
        draw();
      },
    };
    draw();
  });

  /**
   * Waits for the user before the next timer. The promise resolves to false when it is skipped.
   */
  const confirm = (pomodoro) => new Promise((resolve) => {
    screen.print(`Press space to start: ${pomodoro.label}, ${pomodoro.minutes} min`);
    // Keeps the app running while the terminal is not being read, after Ctrl+Z and `bg`.
    const keepAlive = setInterval(() => {}, 60000);
    const end = (confirmed) => {
      clearInterval(keepAlive);
      resolve(confirmed);
    };

    current = {
      pomodoro,
      getProgress: () => ({ elapsed: 0, total: pomodoro.minutes * 60, paused: false, waiting: true }),
      stop: () => clearInterval(keepAlive),
      skip: () => end(false),
      togglePause: () => end(true),
      extend: () => {},
    };
  });

  const quit = async (exitCode) => {
    close();
    current.stop();
    if (options.interruptCommand && !current.getProgress().waiting) {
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
    '+': () => current.extend(),
    q: () => quit(0),
  }, { onSuspend: screen.suspend, onResume: screen.resume });

  const whileOpen = (action) => () => (closing ? null : action());

  // Lets `status`, `pause` and `skip` reach this timer from another terminal.
  const stopServing = keepServing({
    getState: whileOpen(() => ({
      ...commandDetails(current.pomodoro),
      label: current.pomodoro.label,
      ...current.getProgress(),
    })),
    handlers: {
      pause: whileOpen(() => current.togglePause()),
      skip: whileOpen(() => current.skip()),
    },
  });

  // From here on, Ctrl+C exits right away.
  const stopListening = () => {
    process.removeListener('SIGINT', onInterrupt);
    if (stopKeys) {
      stopKeys();
    }
  };

  // Another timer can be reached from now on, even if this one still plays its sound.
  const close = () => {
    closing = true;
    stopListening();
    stopServing();
  };

  const main = async () => {
    let notified;
    let finished = false;
    let idea;

    if (stopKeys) {
      screen.print(KEYS);
    }
    for (const pomodoro of sessions) {
      // Nobody could confirm without a keyboard. After a skip, the user is clearly there.
      if (options.confirm && stopKeys && finished && !await confirm(pomodoro)) {
        finished = false;
        continue;
      }
      let note = stopKeys && KEYS;
      if (pickIdea && !FOCUS_TYPES.includes(pomodoro.type)) {
        note = `Idea for your break: ${idea || pickIdea()}`;
        screen.print(note);
      }
      if (options.startCommand) {
        runCommand(options.startCommand, commandDetails(pomodoro));
      }
      finished = await run(pomodoro, note);

      if (closing) {
        return;
      }

      if (options.endCommand) {
        runCommand(options.endCommand, commandDetails(pomodoro));
      }
      if (finished) {
        const isSaved = options.history && FOCUS_TYPES.includes(pomodoro.type) && saveSession(pomodoro, options.addTask);
        // Only the session that reaches the goal, even when several timers run.
        const reachedGoal = isSaved && options.goal && countFinishedToday() === options.goal;
        idea = pickIdea && pomodoro.type === 'work' ? pickIdea() : undefined;
        const message = [
          reachedGoal && `You reached your daily goal of ${options.goal}!`,
          pomodoro.message,
          idea && `Idea: ${idea}.`,
        ].filter(Boolean).join(' ');
        // Not awaited here, so that in a cycle the next timer starts right away.
        notified = notify({ ...pomodoro, message }, options);
      }
    }
    close();
    await Promise.all([notified, waitForCommands()]);
    process.exit(0);
  };

  return main();
};

module.exports = start;
