const path = require('path');
const { spawn } = require('child_process');
const playSound = require('play-sound');
const { withTimeLimit } = require('./time');
const screen = require('./screen');

const isWindows = process.platform === 'win32';

// Players that support WAV and exit when the sound ends.
const WAV_PLAYERS = ['afplay', 'paplay', 'pw-play', 'aplay', 'play', 'mplayer'];

const MAX_SECONDS = 30;

// The file arrives in an environment variable, so its name needs no quoting.
const WINDOWS_WAV_SCRIPT = '(New-Object Media.SoundPlayer $env:POMODORO_SOUND).PlaySync()';

// Slower to start, but also plays MP3 and other formats.
const WINDOWS_MEDIA_SCRIPT = `
  Add-Type -AssemblyName PresentationCore
  $player = New-Object System.Windows.Media.MediaPlayer
  $player.Open([uri]$env:POMODORO_SOUND)
  for ($i = 0; $i -lt 50 -and -not $player.NaturalDuration.HasTimeSpan; $i++) { Start-Sleep -Milliseconds 100 }
  if (-not $player.NaturalDuration.HasTimeSpan) { exit 1 }
  $player.Play()
  Start-Sleep -Milliseconds ($player.NaturalDuration.TimeSpan.TotalMilliseconds + 200)
`;

// play-sound would open a media player window on Windows.
const createWindowsPlayer = (script) => ({
  player: 'powershell.exe',
  play: (file, done) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      stdio: 'ignore',
      windowsHide: true,
      env: Object.assign({}, process.env, { POMODORO_SOUND: path.resolve(file) }),
    });
    child.on('close', done);
    return child;
  },
});

const report = (err) => {
  if (err) {
    screen.error(`Could not play the sound: ${err.message || `the player exited with code ${err}`}`);
  }
};

const start = (player, file) => new Promise((resolve) => {
  let startError;
  const done = (err) => {
    report(startError || err);
    resolve();
  };

  try {
    const child = player.play(file, done);
    if (child) {
      // Without a listener, a player that cannot start would crash the app.
      child.on('error', (err) => { startError = err; });
    }
  } catch (err) {
    done(err);
  }
});

const findPlayer = (playerBinary, bundled) => {
  if (playerBinary) {
    return playSound({ player: playerBinary });
  }
  if (isWindows) {
    return createWindowsPlayer(bundled ? WINDOWS_WAV_SCRIPT : WINDOWS_MEDIA_SCRIPT);
  }
  return playSound(bundled ? { players: WAV_PLAYERS } : {});
};

/**
 * Returns a function that plays the end sound, or null when there is nothing to play it with.
 * Its promise resolves when the app can exit without cutting off the sound.
 */
const createSound = ({ sound, playSound: customFile, playerBinary }, bundledName) => {
  if (!sound) {
    return null;
  }

  if (customFile) {
    const player = findPlayer(playerBinary, false);
    return () => {
      const played = start(player, customFile);
      // The user's own sound can be long. Except on Windows, it keeps playing after the app exits.
      return isWindows ? withTimeLimit(played, MAX_SECONDS) : Promise.resolve();
    };
  }

  const player = findPlayer(playerBinary, true);
  if (!player.player) {
    return null;
  }
  return () => withTimeLimit(start(player, path.join(__dirname, '../sounds', bundledName)), MAX_SECONDS);
};

module.exports = createSound;
