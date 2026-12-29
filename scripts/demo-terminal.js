'use strict';

// Loaded with `node -r` before the CLI by record-images.js: a fast clock that starts at 14:07,
// and pipes that look like a real terminal.

require('../test/support/fast');

const fastNow = Date.now;
const offset = new Date().setHours(14, 7, 0, 0) - fastNow();
Date.now = () => fastNow() + offset;

// The same in every image, whatever the language of the computer.
const { toLocaleTimeString } = Date.prototype;
Date.prototype.toLocaleTimeString = function (locales, options) {
  return toLocaleTimeString.call(this, 'en-GB', options);
};

// The timer draws every 250 ms. Drawing more often makes the fast clock look smooth.
const { setInterval } = global;
global.setInterval = (action, delay, ...rest) => setInterval(action, delay === 250 ? 80 : delay, ...rest);

const size = { isTTY: true, columns: Number(process.env.COLUMNS), rows: Number(process.env.LINES) };
Object.assign(process.stderr, size);
Object.assign(process.stdout, size);
// One pipe for both, so that the output keeps its order.
process.stdout.write = process.stderr.write.bind(process.stderr);

if (process.env.KEYS) {
  Object.assign(process.stdin, { isTTY: true, setRawMode: () => {} });
}
