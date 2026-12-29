#!/usr/bin/env node
'use strict';

// Records docs/images/ from the real app, with a fast clock, sample data and Google Chrome.
// Run it again after changing how the app looks:
//
//   npm install --no-save playwright-core @xterm/xterm @xterm/addon-unicode11 @xterm/addon-webgl gifenc pngjs
//   git checkout yarn.lock   # npm rewrites it
//   node scripts/record-images.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { setTimeout: sleep } = require('timers/promises');
const { chromium } = require('playwright-core');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
const { PNG } = require('pngjs');

const ROOT = path.join(__dirname, '..');
const IMAGES = path.join(ROOT, 'docs/images');
const FRAME = 100;
const PROMPT = '\x1b[32m$\x1b[0m ';

/**
 * Sample history of about a year, the same on every run.
 */
const createHistory = () => {
  const today = new Date();
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const tasks = ['write report', 'write report', 'code review', 'email'];

  return Array.from({ length: 365 }, (_, daysAgo) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo);
    const isWeekend = [0, 6].includes(date.getDay());
    const usual = Math.floor(random() * (isWeekend ? 3 : 9));
    const count = daysAgo < 9 ? [5, 7, 2, 3, 8, 6, 4, 7, 5][daysAgo] : usual;

    return Array.from({ length: count }, (__, i) => JSON.stringify({
      // Just after midnight, so that none of today's sessions is in the future.
      end: new Date(date.getTime() + i * 1000).toISOString(), minutes: 25, task: tasks[i % tasks.length],
    }));
  }).flat().join('\n');
};

/**
 * Runs the app and returns what it writes, as [milliseconds, text] pairs.
 * `keys` are [milliseconds, key] pairs. Without a "q", the app is stopped after `stopAfter`.
 */
const runApp = async (args, { home, columns, rows, speed = 250, keys = [], stopAfter }) => {
  const output = [];
  const child = spawn(process.execPath, ['-r', path.join(__dirname, 'demo-terminal.js'), 'index.js', ...args], {
    cwd: ROOT,
    env: {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      NOTIFICATIONS: path.join(home, 'notifications'),
      FORCE_COLOR: '1',
      TERM: 'xterm-256color',
      SPEED: speed,
      COLUMNS: columns,
      LINES: rows,
      KEYS: keys.length ? '1' : '',
    },
  });
  const closed = new Promise((resolve, reject) => {
    child.on('close', resolve);
    child.on('error', reject);
  });
  // Starting Node takes a moment, which would only be a pause in the recording.
  let start;
  const started = new Promise((resolve) => {
    child.stderr.setEncoding('utf8').on('data', (text) => {
      start ??= Date.now();
      output.push([Date.now() - start, text]);
      resolve();
    });
  });

  await Promise.race([started, closed]);
  for (const [time, key] of keys) {
    await sleep(start + time - Date.now());
    child.stdin.write(key);
  }
  if (stopAfter) {
    await sleep(stopAfter);
    child.kill();
  }
  await closed;
  return output;
};

/**
 * Opens a terminal window in the browser: `write` sends text to it, `shoot` returns a PNG.
 */
const openTerminal = async (browser, { columns, rows, fontSize }) => {
  const page = await browser.newPage({ viewport: { width: 2000, height: 1400 } });
  await page.setContent(`
    <style>
      body { margin: 0; background: #16181d; font-size: ${fontSize}px; }
      #window { display: inline-block; background: #16181d; }
      #title { background: #24272e; color: #a9b0bd; font-family: system-ui; line-height: 2.2; text-align: center; position: relative; }
      #dots { position: absolute; left: 0.9em; top: 0.6em; display: flex; gap: 0.45em; }
      #dots i { width: 0.7em; height: 0.7em; border-radius: 50%; }
      #terminal { padding: 0.9em 1em; }
      .xterm-viewport, .xterm-scrollable-element { overflow: hidden !important; }
    </style>
    <div id="window">
      <div id="title">
        <span id="dots"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></span>
        <span id="text" style="font-size: 0.8em">Terminal</span>
      </div>
      <div id="terminal"></div>
    </div>`);
  const xterm = path.dirname(require.resolve('@xterm/xterm/package.json'));
  await page.addStyleTag({ path: path.join(xterm, 'css/xterm.css') });
  await page.addScriptTag({ path: path.join(xterm, 'lib/xterm.js') });
  await page.addScriptTag({ path: require.resolve('@xterm/addon-unicode11') });
  await page.addScriptTag({ path: require.resolve('@xterm/addon-webgl') });
  await page.evaluate(([cols, lines, size]) => {
    const terminal = new window.Terminal({
      cols,
      rows: lines,
      allowProposedApi: true,
      convertEol: true,
      cursorBlink: false,
      cursorInactiveStyle: 'none',
      fontFamily: '"Cascadia Mono", Menlo, "DejaVu Sans Mono", monospace',
      fontSize: size,
      scrollback: 0,
      theme: {
        background: '#16181d', foreground: '#d7dae0', red: '#ff6b61', green: '#5fd38d', cyan: '#4cc9e0', blue: '#5b8def', magenta: '#c792ea', yellow: '#f2c14e', brightBlack: '#6b7280', brightGreen: '#7ef0a8', brightCyan: '#7fe3f2',
      },
    });
    terminal.loadAddon(new window.Unicode11Addon.Unicode11Addon());
    terminal.unicode.activeVersion = '11';
    terminal.onTitleChange((title) => { document.querySelector('#text').textContent = title || 'Terminal'; });
    terminal.open(document.querySelector('#terminal'));
    // Draws block characters without gaps. `true` keeps the picture available for screenshots.
    terminal.loadAddon(new window.WebglAddon.WebglAddon(true));
    window.terminal = terminal;
  }, [columns, rows, fontSize]);

  return {
    write: (text) => page.evaluate((data) => new Promise((resolve) => {
      window.terminal.write(data, () => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }), text),
    shoot: () => page.locator('#window').screenshot(),
  };
};

/**
 * Plays [milliseconds, text] pairs in a terminal and returns the frames that differ, with their durations.
 */
const film = async (terminal, events, length) => {
  const frames = [];
  let next = 0;
  for (let time = 0; time < length; time += FRAME) {
    let text = '';
    while (next < events.length && events[next][0] <= time) {
      text += events[next][1];
      next += 1;
    }
    if (text || frames.length === 0) {
      await terminal.write(text);
      frames.push({ png: await terminal.shoot(), delay: 0 });
    }
    frames.at(-1).delay += FRAME;
  }
  return frames;
};

const encodeGif = (frames) => {
  const gif = GIFEncoder();
  const images = frames.map(({ png }) => PNG.sync.read(png));
  const { width, height } = images[0];
  let previous;

  images.forEach(({ data }, index) => {
    const palette = quantize(data, 255);
    const pixels = applyPalette(data, palette);
    // Pixels that did not change stay transparent, which makes the file much smaller.
    const transparentIndex = palette.length;
    const current = new Uint32Array(data.buffer, data.byteOffset, width * height);
    if (previous) {
      current.forEach((color, i) => {
        if (color === previous[i]) {
          pixels[i] = transparentIndex;
        }
      });
    }
    previous = current;
    gif.writeFrame(pixels, width, height, {
      palette: [...palette, [0, 0, 0]], delay: frames[index].delay, transparent: true, transparentIndex, dispose: 1,
    });
  });
  gif.finish();
  return gif.bytes();
};

const recordDemo = async (browser, home) => {
  const size = { columns: 84, rows: 19 };
  const events = [];
  let clock = 0;

  const type = (command) => {
    events.push([clock, `\x1b[2J\x1b[H${PROMPT}`]);
    clock += 500;
    [...command].forEach((char) => {
      events.push([clock, char]);
      clock += 35;
    });
    clock += 400;
    events.push([clock, '\n']);
  };
  const play = async (args, options) => {
    const output = await runApp(args, { home, ...size, ...options });
    output.forEach(([time, text]) => events.push([clock + time, text]));
    clock += output.at(-1)[0];
  };

  type('pomodoro-cli --cycle --theme tomato -a "write report"');
  await play(['--cycle', '--theme', 'tomato', '-a', 'write report'], { keys: [[3200, 'q']] });
  clock += 700;

  type('pomodoro-cli --cycle --big --theme blocks');
  // The work session lasts 6 seconds. The break is paused, to leave time to read its idea.
  await play(['--cycle', '--big', '--theme', 'blocks'], { keys: [[6700, ' '], [8900, 'q']] });
  clock += 500;

  type('pomodoro-cli stats');
  await play(['stats'], {});
  clock += 3500;

  const frames = await film(await openTerminal(browser, { ...size, fontSize: 24 }), events, clock);
  fs.writeFileSync(path.join(IMAGES, 'demo.gif'), encodeGif(frames));
};

const recordThemes = async (browser, home) => {
  const names = ['classic', 'tomato', 'blocks', 'forest', 'ocean', 'rainbow'];
  const size = { columns: 84, rows: names.length * 3 - 1 };
  const outputs = await Promise.all(names.map((name) => (
    runApp(['--theme', name], { home, ...size, stopAfter: 2700 })
  )));
  const terminal = await openTerminal(browser, { ...size, fontSize: 32 });

  await terminal.write(names.map((name, i) => (
    `${PROMPT}pomodoro-cli --theme ${name}\n${outputs[i].map(([, text]) => text).join('')}`
  )).join('\n\n'));
  // The title of the last timer.
  await terminal.write('\x1b]0;\x07\x1b[?25l');
  fs.writeFileSync(path.join(IMAGES, 'themes.png'), await terminal.shoot());
};

const recordYear = async (browser, home) => {
  const size = { columns: 60, rows: 12 };
  const output = await runApp(['stats', '--year'], { home, ...size });
  const terminal = await openTerminal(browser, { ...size, fontSize: 32 });

  await terminal.write(`${PROMPT}pomodoro-cli stats --year\n${output.map(([, text]) => text).join('').trimEnd()}\x1b[?25l`);
  fs.writeFileSync(path.join(IMAGES, 'year.png'), await terminal.shoot());
};

const main = async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-images-'));
  fs.writeFileSync(path.join(home, '.pomodoro-history.jsonl'), createHistory());
  fs.writeFileSync(path.join(home, '.pomodororc.json'), JSON.stringify({ sound: false }));
  fs.mkdirSync(IMAGES, { recursive: true });

  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', args: ['--disable-lcd-text'] });
    await Promise.all([recordDemo, recordThemes, recordYear].map((record) => record(browser, home)));
  } finally {
    await browser?.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
};

main();
