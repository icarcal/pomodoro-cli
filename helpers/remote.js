const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { setTimeout: sleep } = require('timers/promises');

// Protocol: the client sends one line, "<command> <deadline>", and the timer answers with one line of
// JSON, { "state": ... } or { "error": "..." }. A suspended timer gets its commands when it is back,
// so it ignores those whose deadline, in milliseconds since 1970, has passed.
const COMMANDS = ['status', 'pause', 'skip'];
const TIME_LIMIT = 2000;
const MAX_REQUEST = 100;
const MAX_RESPONSE = 1024 * 1024;

// The system limit is 104 bytes on macOS and 108 on Linux.
const MAX_SOCKET_PATH = 100;

const isWindows = process.platform === 'win32';

const getAddress = () => {
  const home = os.homedir();
  const hash = crypto.createHash('sha256').update(home).digest('hex').slice(0, 12);

  if (isWindows) {
    return `\\\\.\\pipe\\pomodoro-cli-${hash}`;
  }
  const address = path.join(home, '.pomodoro.sock');
  // Not os.tmpdir(): it can differ between terminals, and be long too.
  return Buffer.byteLength(address) > MAX_SOCKET_PATH
    ? `/tmp/pomodoro-cli-${hash}/timer.sock`
    : address;
};

/**
 * Anyone can create a directory in /tmp, so only trust one that nobody else can open.
 */
const isTrusted = (address) => {
  if (isWindows || !address.startsWith('/tmp/pomodoro-cli-')) {
    return true;
  }
  const stats = fs.lstatSync(path.dirname(address), { throwIfNoEntry: false });
  return Boolean(stats?.isDirectory() && stats.uid === process.getuid() && (stats.mode & 0o077) === 0);
};

const prepareDirectory = (address) => {
  if (!isWindows && address.startsWith('/tmp/pomodoro-cli-')) {
    fs.mkdirSync(path.dirname(address), { recursive: true, mode: 0o700 });
  }
  return isTrusted(address);
};

const listen = (server, address) => new Promise((resolve, reject) => {
  server.once('error', reject);
  // The socket file is created right here, so the umask gives it mode 0600 from the start.
  const umask = isWindows ? null : process.umask(0o177);
  try {
    server.listen(address, resolve);
  } finally {
    if (umask !== null) {
      process.umask(umask);
    }
  }
});

/**
 * Resolves to true only when nobody listens at the address any more.
 */
const isAbandoned = (address) => new Promise((resolve) => {
  const socket = net.connect(address);
  const finish = (abandoned) => {
    socket.destroy();
    resolve(abandoned);
  };
  socket.setTimeout(TIME_LIMIT, () => finish(false));
  socket.on('connect', () => finish(false));
  socket.on('error', ({ code }) => finish(code === 'ECONNREFUSED'));
});

/**
 * Timers that start together take turns, or one could remove the socket the other just created.
 */
const takeLock = async (lock) => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      fs.closeSync(fs.openSync(lock, 'wx', 0o600));
      return true;
    } catch (err) {
      if (err.code !== 'EEXIST') {
        throw err;
      }
    }
    const stats = fs.statSync(lock, { throwIfNoEntry: false });
    // It is held for milliseconds, so an old one was left by a crash.
    if (stats && Date.now() - stats.mtimeMs > 10000) {
      fs.rmSync(lock, { force: true });
    } else {
      await sleep(50);
    }
  }
  return false;
};

const listenOnSocketFile = async (server, address) => {
  const lock = `${address}.lock`;
  if (!prepareDirectory(address) || !await takeLock(lock)) {
    return false;
  }
  try {
    const stats = fs.lstatSync(address, { throwIfNoEntry: false });
    if (stats) {
      if (!stats.isSocket() || !await isAbandoned(address)) {
        return false;
      }
      fs.rmSync(address, { force: true });
    }
    await listen(server, address);
    return true;
  } finally {
    fs.rmSync(lock, { force: true });
  }
};

const handleConnection = (socket, { getState, handlers }) => {
  let request = '';

  const answer = (response) => {
    if (socket.writable) {
      socket.end(`${JSON.stringify(response)}\n`);
    }
  };
  const run = (line) => {
    const [command, deadline] = line.split(' ');
    if (deadline && Date.now() > Number(deadline)) {
      answer({ error: 'The command came too late.' });
      return;
    }
    if (!COMMANDS.includes(command)) {
      answer({ error: 'Unknown command.' });
      return;
    }
    try {
      if (command !== 'status') {
        handlers[command]();
      }
    } catch {
      answer({ error: 'The command failed.' });
      return;
    }
    // After a skip, the next timer of a cycle starts a moment later.
    setImmediate(() => {
      try {
        answer({ state: getState() ?? null });
      } catch {
        answer({ error: 'The command failed.' });
      }
    });
  };
  const onData = (data) => {
    request += data;
    const end = request.indexOf('\n');
    if (end >= 0 || request.length > MAX_REQUEST) {
      socket.off('data', onData);
      // Ignores the rest of the input.
      socket.resume();
      run(request.slice(0, end >= 0 ? end : MAX_REQUEST).trim());
    }
  };

  // For the whole connection, so that slow clients cannot pile up.
  const timeout = setTimeout(() => socket.destroy(), TIME_LIMIT).unref();
  socket.unref();
  socket.setEncoding('utf8');
  socket.on('data', onData);
  socket.on('end', () => {
    if (!request.includes('\n')) {
      socket.end();
    }
  });
  // Clients may disconnect at any time.
  socket.on('error', () => {});
  socket.on('close', () => clearTimeout(timeout));
};

/**
 * Lets other terminals read and control this timer. Resolves to { close() }, or to null when
 * another timer already does it or it is not possible. The timer works without it, so it never fails.
 */
const serve = async (timer) => {
  // allowHalfOpen: clients such as `nc` can close their side before the answer.
  const server = net.createServer({ allowHalfOpen: true }, (socket) => handleConnection(socket, timer));
  server.unref();

  try {
    const address = getAddress();
    if (isWindows) {
      await listen(server, address);
    } else if (!await listenOnSocketFile(server, address)) {
      return null;
    }
  } catch {
    return null;
  }
  server.on('error', () => {});

  // Closing the server also removes the socket file, right away.
  const close = () => {
    process.off('exit', close);
    server.close();
  };
  process.on('exit', close);

  return { close };
};

/**
 * Serves this timer, and keeps trying while another one has the address. Returns a function that stops.
 */
const keepServing = (timer, interval = 3000) => {
  let stopped = false;
  let server;
  let retry;

  const attempt = async () => {
    const started = await serve(timer);
    if (stopped) {
      started?.close();
    } else if (started) {
      server = started;
    } else {
      retry = setTimeout(attempt, interval).unref();
    }
  };
  attempt();

  return () => {
    stopped = true;
    clearTimeout(retry);
    server?.close();
  };
};

/**
 * Sends a command to the running timer. Resolves to its state after the command, to null when no
 * timer runs, or to undefined when the timer got the command and has no state left (the last timer
 * was skipped).
 */
const request = (command) => new Promise((resolve, reject) => {
  const address = getAddress();
  if (!isTrusted(address)) {
    resolve(null);
    return;
  }

  const socket = net.connect(address);
  let connected = false;
  let response = '';
  const finish = (settle, value) => {
    clearTimeout(timeout);
    socket.destroy();
    settle(value);
  };
  const timeout = setTimeout(() => finish(reject, new Error('The timer did not answer.')), TIME_LIMIT);

  socket.setEncoding('utf8');
  socket.on('connect', () => {
    connected = true;
    socket.write(`${command} ${Date.now() + TIME_LIMIT}\n`);
  });
  socket.on('data', (data) => {
    response += data;
    const end = response.indexOf('\n');
    if (end < 0 && response.length <= MAX_RESPONSE) {
      return;
    }
    try {
      const { state, error } = JSON.parse(response.slice(0, end));
      if (error) {
        finish(reject, new Error(error));
      } else {
        finish(resolve, state ?? undefined);
      }
    } catch {
      finish(reject, new Error('The timer sent an answer that is not valid.'));
    }
  });
  socket.on('error', (err) => {
    // Once connected, 'close' handles it.
    if (!connected) {
      if (['ENOENT', 'ECONNREFUSED'].includes(err.code)) {
        finish(resolve, null);
      } else {
        finish(reject, new Error(`Could not reach the timer: ${err.message}`));
      }
    }
  });
  // The app can exit before it answers, always so when its last timer is skipped.
  socket.on('close', () => finish(resolve, command === 'skip' ? undefined : null));
});

module.exports = { getAddress, serve, keepServing, request };
