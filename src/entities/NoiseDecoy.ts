import { Raycaster } from '../engine/Raycaster';
import type { LineSegment } from '../engine/Raycaster';
import type { Vector2 } from '../engine/Vector2';

export const DECOYS_PER_FLOOR = 2;
export const THROW_RANGE = 240;
export const DECOY_RADIUS = 180;
const SPEED = 400;
const CLEARANCE = 3;
const PULSE_INTERVAL = 2;
const PULSES = 3;
const RING_DURATION = 0.8;

export function landingPoint(start: Vector2, target: Vector2, obstacles: readonly LineSegment[]): Vector2 {
  const offset = target.sub(start);
  const direction = offset.normalize();
  let distance = Math.min(THROW_RANGE, offset.mag());
  for (const segment of obstacles) {
    const hit = Raycaster.getIntersection(start, direction, segment);
    if (hit) distance = Math.min(distance, Math.max(0, hit.param - CLEARANCE));
  }
  return start.add(direction.mul(distance));
}

export class NoiseDecoy {
  pos: Vector2;
  readonly destination: Vector2;
  private readonly start: Vector2;
  private readonly duration: number;
  private elapsed = 0;
  private landedAt: number | null = null;
  private pulses = 0;

  constructor(origin: Vector2, destination: Vector2) {
    this.start = this.pos = origin.clone();
    this.destination = destination.clone();
    this.duration = Math.max(0.18, this.start.dist(destination) / SPEED);
  }

  get height(): number {
    if (this.landedAt !== null) return 0;
    return 200 * this.elapsed * (this.duration - this.elapsed);
  }

  get ringProgress(): number {
    if (this.landedAt === null) return 1;
    const sincePulse = this.elapsed - this.landedAt - (this.pulses - 1) * PULSE_INTERVAL;
    return Math.min(1, sincePulse / RING_DURATION);
  }

  get expired(): boolean {
    return this.pulses === PULSES && this.ringProgress >= 1;
  }

  update(dt: number, obstacles: readonly LineSegment[], onPulse: (pos: Vector2) => void) {
    this.elapsed += dt;
    if (this.landedAt === null) {
      const progress = Math.min(1, this.elapsed / this.duration);
      const next = this.start.add(this.destination.sub(this.start).mul(progress));
      // Recheck the swept path in case a door or a tall cabinet has moved.
      this.pos = landingPoint(this.pos, next, obstacles);
      if (this.pos.distSq(next) > 0.0001) this.landedAt = this.elapsed;
      else if (progress === 1) this.landedAt = this.duration;
      else return;
    }

    while (this.pulses < PULSES && this.elapsed >= this.landedAt + this.pulses * PULSE_INTERVAL) {
      this.pulses++;
      onPulse(this.pos);
    }
  }
}
