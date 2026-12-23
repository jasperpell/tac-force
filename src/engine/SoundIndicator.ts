import { Vector2 } from './Vector2';
import type { SoundType } from './SoundSystem';

export const FLASH_DURATION_BASE = 0.04;
export const FLASH_DURATION_SCALE = 0.12;
export const FLASH_ALPHA_BASE = 0.08;
export const FLASH_ALPHA_LOUDNESS_SCALE = 0.28;

export interface SoundFlash {
  pos: Vector2;
  timer: number;
  duration: number;
  loudness: number;
  type: SoundType;
}

interface PendingFlash {
  pos: Vector2;
  loudness: number;
  type: SoundType;
  remainingDelay: number;
}

export class SoundIndicator {
  flashes: SoundFlash[] = [];
  private pending: PendingFlash[] = [];

  spawn(pos: Vector2, loudness: number, type: SoundType, delay: number = 0): void {
    if (delay > 0) {
      this.pending.push({ pos: pos.clone(), loudness, type, remainingDelay: delay });
      return;
    }

    this.show(pos.clone(), loudness, type, 0);
  }

  private show(pos: Vector2, loudness: number, type: SoundType, age: number) {
    const duration = FLASH_DURATION_BASE + loudness * FLASH_DURATION_SCALE;
    const timer = duration - age;
    if (timer > 0) this.flashes.push({ pos, loudness, type, duration, timer });
  }

  update(dt: number): void {
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      this.flashes[i].timer -= dt;
      if (this.flashes[i].timer <= 0) this.flashes.splice(i, 1);
    }

    for (let i = this.pending.length - 1; i >= 0; i--) {
      const pending = this.pending[i];
      pending.remainingDelay -= dt;
      if (pending.remainingDelay > 0) continue;
      const { pos, loudness, type, remainingDelay } = pending;
      this.pending.splice(i, 1);
      // Only the portion of this step after the scheduled onset ages a new cue.
      this.show(pos, loudness, type, -remainingDelay);
    }
  }
}
