import { describe, expect, it, vi } from 'vitest';
import { LargeCabinet } from '../../entities/LargeCabinet';
import { Raycaster } from '../Raycaster';
import { Vector2 } from '../Vector2';
import { eyePosition, isPointInFOV, isPointInFOVOf } from '../Vision';

const observer = { pos: new Vector2(10, 40), dir: new Vector2(1, 0), radius: 10 };
const wall = { p1: new Vector2(55, 20), p2: new Vector2(55, 60) };
const target = new Vector2(100, 40);

describe('Line of sight', () => {
  it('starts at the eyes, sees through windows and includes a handle on the blocking door', () => {
    const door = { ...wall, isDoor: true };
    expect(eyePosition(observer)).toEqual(new Vector2(15, 40));
    expect(isPointInFOV(observer, target, [{ ...wall, isWindow: true }], [])).toBe(true);
    expect(isPointInFOV(observer, target, [door], [])).toBe(false);
    expect(isPointInFOV(observer, new Vector2(55, 40), [door], [])).toBe(true);
    expect(isPointInFOV(observer, new Vector2(56, 40), [door], [])).toBe(true);
    expect(isPointInFOV(observer, new Vector2(57, 40), [door], [])).toBe(false);
  });

  it('handles zero range, peripheral targets and the angle seam', () => {
    const eye = eyePosition(observer);
    expect(isPointInFOV(observer, eye, [wall], [])).toBe(true);
    expect(isPointInFOV(observer, eye.add(new Vector2(1, 20)), [], [])).toBe(false);
    expect(isPointInFOV(observer, eye.add(new Vector2(5, 20)), [], [])).toBe(true);
    expect(isPointInFOVOf(eye, Math.PI - 0.02, new Vector2(-80, 39), 5, [], [])).toBe(true);
    expect(isPointInFOVOf(eye, -Math.PI + 0.02, new Vector2(-80, 41), 5, [], [])).toBe(true);
  });

  it('includes an exact cabinet edge, then sees through the space left by a push', () => {
    const cabinet = new LargeCabinet(60, 40, 15, 20);
    expect(isPointInFOV(observer, target, [], [cabinet])).toBe(false);
    cabinet.pos.y += 0.1;
    expect(isPointInFOV(observer, target, [], [cabinet])).toBe(true);
    cabinet.pos.y -= 10;
    expect(isPointInFOV(observer, target, [], [cabinet])).toBe(false);
    expect(isPointInFOV(observer, new Vector2(67, 40), [], [cabinet])).toBe(true);
  });

  it('skips distant surfaces and stops on a wall before building any cabinet outlines', () => {
    const cabinet = new LargeCabinet(65, 25, 20, 35);
    const outline = vi.spyOn(cabinet, 'getVisionSegments');
    const cast = vi.spyOn(Raycaster, 'getIntersection');
    try {
      const behind = { p1: new Vector2(10, 20), p2: new Vector2(10, 60) };
      const beyond = { p1: new Vector2(130, 20), p2: new Vector2(130, 60) };
      expect(isPointInFOV(observer, target, [behind, beyond, wall], [cabinet])).toBe(false);
      expect(cast).toHaveBeenCalledTimes(1);
      expect(outline).not.toHaveBeenCalled();
      cabinet.pos.y += 100;
      expect(isPointInFOV(observer, target, [], [cabinet])).toBe(true);
      expect(outline).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });
});
