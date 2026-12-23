import { describe, expect, it } from 'vitest';
import { Raycaster } from '../Raycaster';
import { Vector2 } from '../Vector2';

describe('Raycaster.getIntersection', () => {
  it('returns null for a zero-length ray direction without NaN', () => {
    const seg = { p1: new Vector2(10, 0), p2: new Vector2(10, 20) };
    expect(Raycaster.getIntersection(new Vector2(0, 10), new Vector2(0, 0), seg)).toBeNull();
  });

  it('returns null for a degenerate zero-length segment', () => {
    const seg = { p1: new Vector2(10, 10), p2: new Vector2(10, 10) };
    expect(Raycaster.getIntersection(new Vector2(0, 10), new Vector2(1, 0), seg)).toBeNull();
  });

  it('returns null for parallel segments', () => {
    const seg = { p1: new Vector2(0, 5), p2: new Vector2(50, 5) };
    expect(Raycaster.getIntersection(new Vector2(0, 0), new Vector2(1, 0), seg)).toBeNull();
  });

  it('intersects a perpendicular segment at the expected distance', () => {
    const seg = { p1: new Vector2(25, 0), p2: new Vector2(25, 40) };
    const hit = Raycaster.getIntersection(new Vector2(0, 20), new Vector2(1, 0), seg);
    expect(hit).not.toBeNull();
    expect(hit!.x).toBeCloseTo(25);
    expect(hit!.y).toBeCloseTo(20);
    expect(hit!.param).toBeCloseTo(25);
  });
});
