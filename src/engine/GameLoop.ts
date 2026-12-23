export class GameLoop {
  private isRunning: boolean = false;
  private lastTime: number = 0;
  private accumulator: number = 0;
  private animationFrameId: number | null = null;

  // Fixed timestep for physics/logic (60Hz = ~0.016667 seconds)
  readonly fixedTimestep: number;
  private onUpdate: (dt: number) => void;
  private onRender: (alpha: number) => void;

  constructor(
    onUpdate: (dt: number) => void,
    onRender: (alpha: number) => void,
    targetFps: number = 60
  ) {
    this.fixedTimestep = 1 / targetFps;
    this.onUpdate = onUpdate;
    this.onRender = onRender;
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastTime = performance.now();
    this.accumulator = 0;
    this.animationFrameId = requestAnimationFrame(this.loop.bind(this));
  }

  stop() {
    this.isRunning = false;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  private loop(currentTime: number) {
    if (!this.isRunning) return;

    let frameTime = (currentTime - this.lastTime) / 1000;
    this.lastTime = currentTime;

    // Cap maximum frame time to prevent spiral of death when tab is unfocused or lagging
    if (frameTime > 0.25) {
      frameTime = 0.25;
    }

    this.accumulator += frameTime;

    while (this.accumulator >= this.fixedTimestep) {
      this.onUpdate(this.fixedTimestep);
      // A run can end inside an update, including during a catch-up frame.
      if (!this.isRunning) return;
      this.accumulator -= this.fixedTimestep;
    }

    // Alpha interpolation factor between 0 and 1 for smooth rendering between physics steps
    const alpha = this.accumulator / this.fixedTimestep;
    this.onRender(alpha);

    if (this.isRunning) this.animationFrameId = requestAnimationFrame(this.loop.bind(this));
  }
}
