'use strict';

const assert = require('node:assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { beforeEach, afterEach, it } = require('node:test');
const { setTimeout: sleep } = require('timers/promises');
const { getAddress, keepServing, request } = require('../helpers/remote');

let home;
let stops;

beforeEach((t) => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-'));
  stops = [];
  t.mock.method(os, 'homedir', () => home);
});

afterEach(() => {
  stops.forEach((stop) => stop());
  fs.rmSync(home, { recursive: true, force: true });
});

const start = (label, handlers = {}) => {
  const stop = keepServing({ getState: () => ({ label }), handlers }, 50);
  stops.push(stop);
  return stop;
};

const waitForLabel = async (label) => {
  for (let i = 0; i < 100; i += 1) {
    const state = await request('status');
    if (state && state.label === label) {
      return;
    }
    await sleep(50);
  }
  throw new Error(`${label} was never reachable`);
};

const send = (line) => new Promise((resolve, reject) => {
  const socket = net.connect(getAddress(), () => socket.write(`${line}\n`));
  let answer = '';
  socket.on('data', (data) => { answer += data; });
  socket.on('error', reject);
  socket.on('close', () => resolve(JSON.parse(answer)));
});

it('reaches the next timer when the first one ends', async () => {
  const stopFirst = start('first');
  await waitForLabel('first');
  start('second');
  await sleep(200);
  await waitForLabel('first');
  stopFirst();
  await waitForLabel('second');
});

it('does not start serving after it was stopped', async () => {
  start('stopped')();
  await sleep(300);
  assert.strictEqual(await request('status'), null);
});

it('ignores a command that comes too late', async () => {
  let pauses = 0;
  start('timer', { pause: () => { pauses += 1; } });
  await waitForLabel('timer');
  assert.match((await send(`pause ${Date.now() - 1}`)).error, /too late/);
  assert.strictEqual(pauses, 0);
  await send(`pause ${Date.now() + 1000}`);
  await send('pause');
  assert.strictEqual(pauses, 2);
});
