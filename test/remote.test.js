'use strict';

const assert = require('node:assert');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { afterEach, beforeEach, mock, test } = require('node:test');
const { getAddress, request, serve } = require('../helpers/remote');

const ROOT = path.join(__dirname, '..');
const unixOnly = { skip: process.platform === 'win32' && 'Windows has no socket file' };
const STATE = {
  type: 'work', label: 'Work 2/4', task: 'email', minutes: 25, elapsed: 450.4, total: 1500, paused: false, waiting: false,
};

let home;
let servers;

const setHome = (directory) => {
  mock.restoreAll();
  mock.method(os, 'homedir', () => directory);
};

const startServer = async ({ state = { ...STATE }, ...handlers } = {}) => {
  const server = await serve({
    getState: () => state,
    handlers: { pause: () => { state.paused = !state.paused; }, skip: () => {}, ...handlers },
  });
  if (server) {
    servers.push(server);
  }
  return server;
};

/**
 * Sends raw text and resolves to everything the server answers.
 */
const send = (text) => new Promise((resolve) => {
  const socket = net.connect(getAddress(), () => socket.write(text));
  let answer = '';
  socket.on('data', (data) => { answer += data; });
  socket.on('error', () => {});
  socket.on('close', () => resolve(answer));
});

/**
 * Runs code in another process that has the same temporary home.
 */
const runNode = async (code) => {
  const child = spawn(process.execPath, ['-e', code], {
    cwd: ROOT,
    env: { ...process.env, HOME: os.homedir(), USERPROFILE: os.homedir() },
    timeout: 15000,
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (data) => { stdout += data; });
  child.stderr.on('data', (data) => { stderr += data; });
  const [exitCode, signal] = await once(child, 'close');
  return { code: exitCode, signal, stdout, stderr };
};

const SERVE = "require('./helpers/remote').serve({ getState: () => ({}), handlers: {} })";
const crash = () => runNode(`${SERVE}.then(() => process.kill(process.pid, 'SIGKILL'))`);

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-'));
  servers = [];
  setHome(home);
});

afterEach(() => {
  servers.forEach((server) => server.close());
  mock.restoreAll();
  fs.rmSync(home, { recursive: true, force: true });
});

test('reads and controls the timer', async () => {
  await startServer();

  assert.deepStrictEqual(await request('status'), STATE);
  assert.strictEqual((await request('pause')).paused, true);
  assert.strictEqual((await request('pause')).paused, false);
});

test('answers a skip with the state of the next timer', async () => {
  const state = { ...STATE };
  await startServer({ state, skip: () => Promise.resolve().then(() => { state.label = 'Break'; }) });

  assert.strictEqual((await request('skip')).label, 'Break');
});

test('tells a skipped last timer from no timer', async () => {
  const server = await startServer({ state: null });
  assert.strictEqual(await request('skip'), undefined);
  server.close();
  assert.strictEqual(await request('skip'), null);
  assert.strictEqual(await request('status'), null);
});

test('a second server gives up and the first keeps working', async () => {
  const first = await startServer();

  assert.strictEqual(await startServer(), null);
  assert.deepStrictEqual(await request('status'), STATE);

  first.close();
  // Windows frees the name a moment later.
  let next = null;
  for (let attempt = 0; !next && attempt < 20; attempt += 1) {
    next = await startServer();
    if (!next) {
      await sleep(50);
    }
  }
  assert.ok(next);
});

test('only one of several servers that start together wins', async () => {
  await crash();
  const code = `${SERVE}.then((server) => { console.log(server ? 'yes' : 'no'); setTimeout(() => {}, 3000); })`;
  const results = await Promise.all(Array.from({ length: 5 }, () => runNode(code)));

  assert.deepStrictEqual(results.map(({ stdout }) => stdout.trim()).sort(), ['no', 'no', 'no', 'no', 'yes']);
});

test('answers unknown commands and garbage with an error', async () => {
  await startServer();

  for (const text of ['stop\n', '\n', 'constructor\n', '\0\xff{"a":\n', 'x'.repeat(100000)]) {
    assert.deepStrictEqual(JSON.parse(await send(text)), { error: 'Unknown command.' });
  }
  await assert.rejects(request('stop'), /Unknown command/);
  assert.deepStrictEqual(await request('status'), STATE);
});

test('runs only the first command of a connection', async () => {
  let pauses = 0;
  await startServer({ pause: () => { pauses += 1; } });

  await send('pause\npause\n');
  assert.strictEqual(pauses, 1);
});

test('survives errors in the timer', async () => {
  await startServer({ pause: () => { throw new Error('broken'); } });

  await assert.rejects(request('pause'), /The command failed/);
  assert.deepStrictEqual(await request('status'), STATE);
});

test('survives clients that disconnect early', async () => {
  await startServer();

  for (const text of ['', 'sta', 'status\n']) {
    const socket = net.connect(getAddress());
    await once(socket, 'connect');
    socket.write(text);
    socket.destroy();
  }
  assert.deepStrictEqual(await request('status'), STATE);
});

test('disconnects clients that never write and serves others meanwhile', async () => {
  await startServer();
  const silent = send('');

  assert.deepStrictEqual(await request('status'), STATE);
  assert.strictEqual(await silent, '');
});

test('gives up when the timer does not answer', async () => {
  const sockets = [];
  const server = net.createServer((socket) => sockets.push(socket));
  server.listen(getAddress());
  await once(server, 'listening');

  try {
    await assert.rejects(request('status'), /did not answer/);
  } finally {
    sockets.forEach((socket) => socket.destroy());
    server.close();
  }
});

test('does not keep the process alive, not even with a client connected', async () => {
  const { code, stdout } = await runNode(`
    ${SERVE}.then((server) => {
      if (!server) process.exit(3);
      require('net').connect(require('./helpers/remote').getAddress()).unref();
      setTimeout(() => {
        const idle = Date.now();
        process.on('exit', () => console.log(Date.now() - idle < 1000));
      }, 300);
    });
  `);
  assert.deepStrictEqual({ code, stdout }, { code: 0, stdout: 'true\n' });
  assert.strictEqual(await request('status'), null);
});

test('replaces the socket left by a crash', async () => {
  await crash();
  assert.strictEqual(fs.existsSync(getAddress()), process.platform !== 'win32');
  assert.strictEqual(await request('status'), null);

  assert.ok(await startServer());
  assert.deepStrictEqual(await request('status'), STATE);
});

test('never removes a file that is not a socket', unixOnly, async () => {
  fs.writeFileSync(getAddress(), 'mine');

  assert.strictEqual(await startServer(), null);
  assert.strictEqual(fs.readFileSync(getAddress(), 'utf8'), 'mine');
});

test('replaces a lock left by a crash', unixOnly, async () => {
  const lock = `${getAddress()}.lock`;
  fs.writeFileSync(lock, '');
  fs.utimesSync(lock, new Date(0), new Date(0));

  assert.ok(await startServer());
  assert.strictEqual(fs.existsSync(lock), false);
});

test('the socket is private and removed on close and on exit', unixOnly, async () => {
  const server = await startServer();
  assert.strictEqual(fs.statSync(getAddress()).mode & 0o777, 0o600);
  assert.deepStrictEqual(fs.readdirSync(home), ['.pomodoro.sock']);

  server.close();
  assert.deepStrictEqual(fs.readdirSync(home), []);

  for (const end of ['', 'process.exit(0)']) {
    const { stdout } = await runNode(
      `${SERVE}.then(() => { console.log(require('fs').readdirSync(require('os').homedir()).join()); ${end} })`,
    );
    assert.strictEqual(stdout.trim(), '.pomodoro.sock');
    assert.deepStrictEqual(fs.readdirSync(home), []);
  }
});

test('works when the path of the home is long', async () => {
  setHome(path.join(home, 'é'.repeat(60)));
  const address = getAddress();
  const directory = path.dirname(address);
  assert.ok(Buffer.byteLength(address) <= 100);

  try {
    await startServer();
    assert.deepStrictEqual(await request('status'), STATE);

    if (process.platform !== 'win32') {
      assert.strictEqual(fs.statSync(directory).mode & 0o777, 0o700);
      // Somebody else could have created it.
      fs.chmodSync(directory, 0o755);
      assert.strictEqual(await request('status'), null);
      assert.strictEqual(await startServer(), null);
    }
  } finally {
    if (process.platform !== 'win32') {
      servers.forEach((server) => server.close());
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }
});

const runCommand = (call) => runNode(`require('./commands/remote').${call}`);

test('the commands print the state', async () => {
  const state = { ...STATE, task: 'e\u001b[31mma\nil' };
  await startServer({ state, skip: () => Object.assign(state, { type: 'shortBreak', label: 'Break', task: undefined, waiting: true }) });

  assert.deepStrictEqual(await runCommand('showStatus()'), {
    code: 0, signal: null, stdout: '🍅 17:30 Work 2/4 ema il\n', stderr: '',
  });
  const json = JSON.parse((await runCommand('showStatus({ json: true })')).stdout);
  assert.deepStrictEqual(json, { ...state, left: 1050 });

  assert.strictEqual((await runCommand('pauseTimer()')).stdout, '🍅 17:30 Work 2/4 ema il (paused)\n');
  assert.strictEqual((await runCommand('pauseTimer()')).stdout, '🍅 17:30 Work 2/4 ema il\n');
  assert.strictEqual((await runCommand('skipTimer()')).stdout, '☕ 17:30 Break (waiting)\n');
});

test('skipping the last timer works even if the app exits before it answers', async () => {
  const timer = runNode(`
    require('./helpers/remote').serve({ getState: () => null, handlers: { skip: () => process.exit(0) } })
      .then(() => setTimeout(() => {}, 10000));
  `);
  while (await request('status') === null) {
    await sleep(50);
  }

  const { code, stdout } = await runCommand('skipTimer()');
  assert.deepStrictEqual({ code, stdout }, { code: 0, stdout: 'Skipped.\n' });
  assert.strictEqual((await timer).code, 0);
});

test('the commands fail when no timer runs, and only the status is quiet about it', async () => {
  const failure = { code: 1, signal: null, stdout: '' };

  assert.deepStrictEqual(await runCommand('showStatus()'), { ...failure, stderr: '' });
  assert.deepStrictEqual(await runCommand('pauseTimer()'), { ...failure, stderr: 'No timer is running.\n' });
  assert.deepStrictEqual(await runCommand('skipTimer()'), { ...failure, stderr: 'No timer is running.\n' });
});
