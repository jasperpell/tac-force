import { describe, expect, it } from 'vitest';
import { barrelOffset, EXTENDED, fitBarrel } from '../Barrel';
import { Vector2 } from '../Vector2';

const pivot = new Vector2(20, 20);
const right = new Vector2(1, 0);
const wall = (x: number, y = 0) => ({ p1: new Vector2(x, y), p2: new Vector2(x, 40) });

describe('barrel placement', () => {
  it('fully extends in open space and uses recoil as a translation', () => {
    expect(fitBarrel(pivot, right, 20, [wall(50)])).toBe(EXTENDED);
    const kick = fitBarrel(pivot, right, 20, [], 5);
    expect(kick).toEqual({ pullBack: 5, scale: 1 });
    expect(barrelOffset(kick, 20)).toBe(15);
  });

  it('tucks in between cover on both sides without pushing the stock through the rear wall', () => {
    const pose = fitBarrel(pivot, right, 20, [wall(26), wall(16)], 5);
    expect(barrelOffset(pose, 0)).toBeCloseTo(-2.5);
    expect(barrelOffset(pose, 20)).toBeCloseTo(4.5);
    expect(barrelOffset(pose, 10)).toBeCloseTo(1);
  });

  it('accounts for the width of the barrel at a corner missed by the sight ray', () => {
    const pose = fitBarrel(pivot, right, 20, [wall(35, 21)]);
    expect(barrelOffset(pose, 20)).toBeCloseTo(15 - Math.sqrt(1.5 ** 2 - 1));
  });
});
