const { InvalidArgumentError } = require('commander');

/**
 * Formats seconds as mm:ss. Minutes keep counting past an hour, so 90 minutes is 90:00.
 */
const formatTime = (seconds) => {
  const whole = Math.floor(seconds);
  const pad = (value) => String(value).padStart(2, '0');

  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`;
};

const parseWholeNumber = (value) => {
  if (!/^\d+$/.test(value) || Number(value) < 1) {
    throw new InvalidArgumentError('It must be a whole number, 1 or more.');
  }
  return Number(value);
};

/**
 * Resolves when the promise does, or after some seconds.
 */
const withTimeLimit = (promise, seconds) => new Promise((resolve) => {
  const timeout = setTimeout(resolve, seconds * 1000);
  promise.then(() => {
    clearTimeout(timeout);
    resolve();
  });
});

module.exports = { formatTime, parseWholeNumber, withTimeLimit };
