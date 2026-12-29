'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '../..');

/**
 * Runs the CLI with a fast clock and a temporary home directory that contains `files`.
 */
const runCli = (args, { env = {}, files = {}, onStart = () => {} } = {}) => new Promise((resolve, reject) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pomodoro-'));
  const notifications = path.join(home, 'notifications');
  Object.entries(files).forEach(([name, content]) => fs.writeFileSync(path.join(home, name), content));
  const child = spawn(process.execPath, ['-r', path.join(__dirname, 'fast.js'), 'index.js', ...args], {
    cwd: ROOT,
    env: { ...process.env, HOME: home, USERPROFILE: home, NOTIFICATIONS: notifications, ...env },
    timeout: 30000,
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (data) => { stdout += data; });
  child.stderr.on('data', (data) => { stderr += data; });
  child.on('error', reject);
  child.on('close', (code, signal) => {
    const shown = fs.existsSync(notifications)
      ? fs.readFileSync(notifications, 'utf8').trim().split('\n').map(JSON.parse)
      : [];
    const historyFile = path.join(home, '.pomodoro-history.jsonl');
    const history = fs.existsSync(historyFile) ? fs.readFileSync(historyFile, 'utf8') : '';
    fs.rmSync(home, { recursive: true, force: true });
    resolve({ code, signal, stdout, stderr, notifications: shown, history });
  });
  onStart(child, home);
});

module.exports = { runCli, ROOT };
