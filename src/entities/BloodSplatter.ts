import { Vector2 } from '../engine/Vector2';
import { Raycaster } from '../engine/Raycaster';
import type { LineSegment } from '../engine/Raycaster';

type BloodDrop = {
  offset: Vector2;
  radiusX: number;
  radiusY: number;
  rotation: number;
};

const BLOOD_COLOR = '#8a1f1f';

export class BloodSplatter {
  pos: Vector2;
  drops: BloodDrop[];
  readonly extent: number;

  constructor(pos: Vector2, drops: BloodDrop[]) {
    this.pos = pos;
    this.drops = drops;
    this.extent = drops.reduce((extent, drop) =>
      Math.max(extent, Math.max(Math.abs(drop.offset.x), Math.abs(drop.offset.y)) +
        Math.max(drop.radiusX, drop.radiusY)), 0);
  }

  static createAround(pos: Vector2, radius: number = 10, intensity: number = 1, walls: LineSegment[] = []) {
    const targetCount = Math.floor(10 + Math.random() * 10 * intensity);
    const drops: BloodDrop[] = [];
    let attempts = 0;
    const maxAttempts = targetCount * 5;

    while (drops.length < targetCount && attempts < maxAttempts) {
      attempts++;
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * radius * (1.2 + Math.random() * 2.8);
      const offset = new Vector2(Math.cos(angle) * dist, Math.sin(angle) * dist);

      if (!BloodSplatter.isOffsetReachable(pos, offset, walls)) continue;

      const size = (0.4 + Math.random() * 1.2) * intensity;

      drops.push({
        offset,
        radiusX: size * (0.7 + Math.random() * 0.6),
        radiusY: size * (0.5 + Math.random() * 0.5),
        rotation: Math.random() * Math.PI * 2,
      });
    }

    return new BloodSplatter(pos, drops);
  }

  private static isOffsetReachable(origin: Vector2, offset: Vector2, walls: LineSegment[]): boolean {
    const dist = offset.mag();
    if (dist === 0) return true;

    const dir = offset.mul(1 / dist);
    for (const wall of walls) {
      const hit = Raycaster.getIntersection(origin, dir, wall);
      if (hit && hit.param > 0 && hit.param < dist - 0.5) {
        return false;
      }
    }
    return true;
  }

  static createAt(pos: Vector2, sprayDir?: Vector2, intensity: number = 1) {
    const dropCount = Math.floor((4 + Math.random() * 5) * intensity);
    const baseAngle = sprayDir && sprayDir.magSq() > 0
      ? Math.atan2(sprayDir.y, sprayDir.x)
      : Math.random() * Math.PI * 2;
    const drops: BloodDrop[] = [];

    for (let i = 0; i < dropCount; i++) {
      const dist = (1 + Math.random() * 8) * intensity;
      const angle = baseAngle + (Math.random() - 0.5) * Math.PI * 0.9;
      const size = (0.4 + Math.random() * 1.2) * intensity;

      drops.push({
        offset: new Vector2(Math.cos(angle) * dist, Math.sin(angle) * dist),
        radiusX: size * (0.7 + Math.random() * 0.6),
        radiusY: size * (0.5 + Math.random() * 0.5),
        rotation: Math.random() * Math.PI * 2,
      });
    }

    return new BloodSplatter(pos, drops);
  }

  draw(ctx: CanvasRenderingContext2D, isDim: boolean = false) {
    ctx.fillStyle = isDim ? BloodSplatter.dimColor(BLOOD_COLOR) : BLOOD_COLOR;

    for (const drop of this.drops) {
      const x = this.pos.x + drop.offset.x;
      const y = this.pos.y + drop.offset.y;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(drop.rotation);
      ctx.beginPath();
      ctx.ellipse(0, 0, drop.radiusX, drop.radiusY, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private static dimColor(hex: string): string {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const f = 0.4;
    const toHex = (v: number) => Math.round(v * f).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }
}
