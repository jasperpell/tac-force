import { describe, expect, it } from 'vitest';
import { BloodSplatter } from '../../entities/BloodSplatter';
import { DrawBounds } from '../DrawBounds';
import { Vector2 } from '../Vector2';

describe('Canvas drawing bounds', () => {
  const bounds = new DrawBounds({ left: -30.5, top: 123.5, width: 365, height: 190 });

  it('keeps long walls and open doors crossing a view with both endpoints outside', () => {
    const a = new Vector2(-200, 170);
    const b = new Vector2(800, 170);
    const c = new Vector2(100, 50);
    const d = new Vector2(130, 400);
    for (const [p1, p2] of [[a, b], [b, a], [c, d], [d, c]]) {
      expect(bounds.wall({ p1, p2 })).toBe(true);
    }
    expect(bounds.wall({ p1: new Vector2(500, 100), p2: b })).toBe(false);
    expect(bounds.wall({ p1: new Vector2(50, 400), p2: d })).toBe(false);
  });

  it('allows an edge shadow, a door handle, a wide cabinet and a distant flash into the frame', () => {
    expect(bounds.around(new Vector2(-33, 150))).toBe(true);
    expect(bounds.wall({ p1: new Vector2(100, 118), p2: new Vector2(110, 117) })).toBe(true);
    expect(bounds.around(new Vector2(355, 170), 24, 10)).toBe(true);
    expect(bounds.around(new Vector2(355, 170), 5, 24)).toBe(false);
    expect(bounds.around(new Vector2(200, 600), 300)).toBe(true);
    expect(bounds.around(new Vector2(200, 700), 300)).toBe(false);
  });

  it('includes a room covering the view and excludes one on the other side of the floor', () => {
    expect(bounds.room({ x: -100, y: -100, w: 700, h: 700 })).toBe(true);
    expect(bounds.room({ x: 50, y: -100, w: 90, h: 200 })).toBe(false);
  });

  it('includes a rotated drop even when the center of the effect is outside the viewport', () => {
    const effect = new BloodSplatter(new Vector2(-90, 170), [
      { offset: new Vector2(57, 0), radiusX: 1, radiusY: 4, rotation: Math.PI / 2 },
      { offset: new Vector2(2, -8), radiusX: 1, radiusY: 1, rotation: 0 },
    ]);
    expect(effect.extent).toBe(61);
    expect(bounds.around(effect.pos)).toBe(false);
    expect(bounds.around(effect.pos, effect.extent)).toBe(true);
  });
});
