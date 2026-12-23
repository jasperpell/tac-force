import { describe, expect, it, vi } from 'vitest';
import { Vector2 } from '../../engine/Vector2';
import { landingPoint, NoiseDecoy, THROW_RANGE } from '../NoiseDecoy';

describe('Noise decoy', () => {
  const start = new Vector2(10, 40);
  const aim = new Vector2(510, 40);
  const obstacle = { p1: new Vector2(120, 0), p2: new Vector2(120, 80) };

  it('caps range and leaves closer targets alone', () => {
    expect(landingPoint(start, aim, []).dist(start)).toBe(THROW_RANGE);
    expect(landingPoint(start, start, [])).toEqual(start);
    const near = new Vector2(50, 40);
    expect(landingPoint(start, near, [obstacle])).toEqual(near);
  });

  it.each(['isWindow', 'isDoor', 'isLargeCabinet', 'isBreakable'])('stops at the first %s surface', flag => {
    const result = landingPoint(start, aim, [
      { p1: new Vector2(175, 0), p2: new Vector2(175, 80) },
      { ...obstacle, [flag]: true },
    ]);
    expect(result).toEqual(new Vector2(117, 40));
  });

  it('sweeps each flight step so a door swinging shut can intercept it', () => {
    const decoy = new NoiseDecoy(start, landingPoint(start, aim, []));
    const beep = vi.fn();
    decoy.update(0.1, [], beep);
    expect(decoy.height).toBeGreaterThan(0);
    expect(beep).not.toHaveBeenCalled();
    decoy.update(0.3, [obstacle], beep);
    expect(decoy.height).toBe(0);
    expect(decoy.pos).toEqual(new Vector2(117, 40));
    expect(beep).toHaveBeenCalledExactlyOnceWith(decoy.pos);
  });

  it.each([30, 60, 120])('emits three pulses only after landing at %i Hz and then expires', hz => {
    const end = landingPoint(start, aim, [obstacle]);
    const decoy = new NoiseDecoy(start, end);
    const times: number[] = [];
    for (let i = 1; i <= 6 * hz; i++) {
      decoy.update(1 / hz, [obstacle], pos => {
        expect(pos.x).toBeCloseTo(end.x);
        expect(pos.y).toBeCloseTo(end.y);
        times.push(i / hz);
      });
    }
    expect(times).toHaveLength(3);
    expect(times[0]).toBeGreaterThanOrEqual(start.dist(end) / 400);
    expect(times[1] - times[0]).toBeCloseTo(2);
    expect(times[2] - times[1]).toBeCloseTo(2);
    expect(decoy.expired).toBe(true);
  });
});
