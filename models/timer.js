/**
 * Measures time with the clock instead of counting ticks, so a busy or sleeping computer
 * does not make the timer late.
 */
class Timer {
  constructor(seconds, now = Date.now) {
    this.total = seconds;
    this.now = now;
    this.startedAt = now();
  }

  get elapsed() {
    const seconds = (this.now() - this.startedAt) / 1000;
    return Math.min(this.total, Math.max(0, seconds));
  }

  get done() {
    return this.elapsed >= this.total;
  }
}

module.exports = Timer;
