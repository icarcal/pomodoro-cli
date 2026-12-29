const path = require('path');
const { spawn } = require('child_process');
const playSound = require('play-sound');

// Players that support WAV and exit when the sound ends.
const WAV_PLAYERS = ['afplay', 'paplay', 'pw-play', 'aplay', 'play', 'mplayer'];

const report = (err) => {
  if (err) {
    console.error(`Could not play the sound: ${err.message || `the player exited with code ${err}`}`);
  }
};

const start = (player, file, done) => {
  let startError;
  const child = player.play(file, (err) => done(startError || err));
  if (child) {
    // Without a listener, a player that cannot start would crash the app.
    child.on('error', (err) => { startError = err; });
  }
};

// Windows has no command-line player, and play-sound would open a media player window.
const playOnWindows = (file, done) => {
  const child = spawn('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    '(New-Object Media.SoundPlayer $env:POMODORO_SOUND).PlaySync()',
  ], {
    stdio: 'ignore',
    windowsHide: true,
    env: Object.assign({}, process.env, { POMODORO_SOUND: file }),
  });
  let startError;
  child.on('error', (err) => { startError = err; });
  child.on('close', (code) => done(startError || code));
};

/**
 * Returns a function that plays the end sound, or null when there is nothing to play it with.
 * Its promise resolves when a bundled sound has finished. It does not wait for the user's own
 * sounds, because they can be long and some players never exit.
 */
const createSound = ({ sound, playSound: customFile, playerBinary }, bundledName) => {
  if (!sound) {
    return null;
  }

  const playerArgs = playerBinary ? { player: playerBinary } : {};

  if (customFile) {
    const player = playSound(playerArgs);
    return () => {
      start(player, customFile, report);
      return Promise.resolve();
    };
  }

  const file = path.join(__dirname, '../sounds', bundledName);
  let play = playOnWindows;

  if (playerBinary || process.platform !== 'win32') {
    const player = playSound(Object.assign({ players: WAV_PLAYERS }, playerArgs));
    if (!player.player) {
      return null;
    }
    play = (soundFile, done) => start(player, soundFile, done);
  }

  return () => new Promise((resolve) => {
    play(file, (err) => {
      report(err);
      resolve();
    });
  });
};

module.exports = createSound;
