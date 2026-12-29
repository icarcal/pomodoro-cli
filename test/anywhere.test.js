'use strict';

const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { it } = require('node:test');
const { ROOT } = require('./support/cli');

it('shows, pauses and skips a running cycle from another terminal', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-'));
  const env = { ...process.env, HOME: home, USERPROFILE: home, NOTIFICATIONS: path.join(home, 'notifications'), SPEED: '1' };
  const start = (args) => spawn(process.execPath, ['-r', path.join(__dirname, 'support/fast.js'), 'index.js', ...args], { cwd: ROOT, env });
  const run = (...args) => new Promise((resolve) => {
    const child = start(args);
    let stdout = '';
    child.stdout.on('data', (data) => { stdout += data; });
    child.on('close', (code) => resolve({ code, stdout }));
  });

  assert.deepStrictEqual(await run('status'), { code: 1, stdout: '' });

  const timer = start(['--cycle', '--no-sound', '-a', 'email']);
  const closed = new Promise((resolve) => { timer.on('close', resolve); });
  t.after(async () => {
    timer.kill();
    await closed;
    fs.rmSync(home, { recursive: true, force: true });
  });

  let status;
  for (let i = 0; i < 50 && !(status && status.code === 0); i += 1) {
    status = await run('status');
  }
  assert.match(status.stdout, /^🍅 2[45]:\d\d Work 1\/4 email\n$/u);

  assert.match((await run('pause')).stdout, /\(paused\)/);
  assert.strictEqual(JSON.parse((await run('status', '--json')).stdout).paused, true);
  assert.doesNotMatch((await run('pause')).stdout, /\(paused\)/);

  assert.match((await run('skip')).stdout, /Short break/);
  assert.match((await run('skip')).stdout, /Work 2\/4/);
});
