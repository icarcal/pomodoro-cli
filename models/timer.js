/**
 * Measures time with the clock instead of counting ticks, so a busy or sleeping computer
 * does not make the timer late.
 */
class Timer {
  constructor(seconds, now = Date.now) {
    this.total = seconds;
    this.now = now;
    this.startedAt = now();
    this.pausedAt = null;
  }

  get paused() {
    return this.pausedAt !== null;
  }

  get elapsed() {
    const until = this.paused ? this.pausedAt : this.now();
    return Math.min(this.total, Math.max(0, (until - this.startedAt) / 1000));
  }

  get done() {
    return this.elapsed >= this.total;
  }

  get endsAt() {
    return new Date(this.now() + (this.total - this.elapsed) * 1000);
  }

  extend(seconds) {
    this.total += seconds;
  }

  togglePause() {
    if (this.paused) {
      this.startedAt += this.now() - this.pausedAt;
      this.pausedAt = null;
    } else {
      this.pausedAt = this.now();
    }
  }
}

module.exports = Timer;
