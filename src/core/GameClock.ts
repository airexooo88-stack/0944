/**
 * High-resolution clock + fixed-step accumulator helper.
 * Keeps physics deterministic-ish at variable frame rate.
 */
export class GameClock {
  private last = performance.now() / 1000;
  private accumulator = 0;
  private readonly step: number;
  private readonly maxStepsPerFrame: number;

  public elapsed = 0;

  constructor(stepHz = 120, maxStepsPerFrame = 6) {
    this.step = 1 / stepHz;
    this.maxStepsPerFrame = maxStepsPerFrame;
  }

  /** Returns (dt, fixedDt, steps) for this frame. */
  public tick(now: number): { dt: number; fixedDt: number; steps: number } {
    const t = now / 1000;
    let dt = t - this.last;
    this.last = t;

    // Clamp huge frame deltas (tab returns from background)
    if (dt > 0.25) dt = 0.25;
    this.elapsed += dt;

    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= this.step && steps < this.maxStepsPerFrame) {
      this.accumulator -= this.step;
      steps += 1;
    }
    // Discard leftover if we hit cap — better than spiral of death.
    if (this.accumulator > this.step * this.maxStepsPerFrame) {
      this.accumulator = 0;
    }

    return { dt, fixedDt: this.step, steps };
  }
}
