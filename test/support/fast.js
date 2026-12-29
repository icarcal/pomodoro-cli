'use strict';

// Loaded with `node -r` before the CLI: makes the clock run faster (SPEED times) and records
// notifications instead of showing them.

const fs = require('fs');
const Module = require('module');

const realNow = Date.now;
const start = realNow();
Date.now = () => start + (realNow() - start) * Number(process.env.SPEED || 200);

const load = Module._load;
Module._load = function (request, ...rest) {
  if (request !== 'node-notifier') {
    return load.call(this, request, ...rest);
  }
  return {
    notify: (notification, done) => {
      fs.appendFileSync(process.env.NOTIFICATIONS, `${JSON.stringify(notification)}\n`);
      setImmediate(done);
    },
  };
};
