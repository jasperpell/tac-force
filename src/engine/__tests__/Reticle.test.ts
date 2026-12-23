import { createCanvas } from 'canvas';
import { describe, expect, it } from 'vitest';
import { drawReticle, getReticle } from '../Reticle';
import { Vector2 } from '../Vector2';

const ready = { ammo: 10, isReloading: false, reloadTimer: 0, reloadDuration: 2, isADS: false };

describe('Aiming reticle', () => {
  it('spreads with the weapon and stays compact at the maximum turn penalty', () => {
    function gap(angle: number) {
      const reticle = getReticle(ready, angle, false);
      if (reticle.kind !== 'aim') throw new Error('Expected aim reticle');
      return reticle.gap;
    }
    expect(gap(0)).toBeGreaterThanOrEqual(4);
    expect(gap(Math.PI / 120)).toBeLessThan(gap(Math.PI / 48));
    expect(gap(Math.PI / 48)).toBeLessThan(gap(Math.PI / 16));
    expect(gap(Math.PI / 16)).toBeLessThan(gap(1));
    expect(gap(1)).toBeLessThan(28);
  });

  it('shows reload progress with an empty magazine, then returns to the appropriate mode', () => {
    const empty = { ...ready, ammo: 0 };
    const loading = { ...empty, isReloading: true };
    expect(getReticle(empty, 0, false)).toEqual({ kind: 'empty' });
    expect(getReticle({ ...loading, reloadTimer: 2 }, 0, false)).toEqual({ kind: 'reload', progress: 0 });
    expect(getReticle({ ...loading, reloadTimer: 1.5 }, 0, false)).toEqual({ kind: 'reload', progress: 0.25 });
    expect(getReticle({ ...loading, reloadTimer: -0.1 }, 0, false)).toEqual({ kind: 'reload', progress: 1 });
    expect(getReticle(empty, 0, true)).toEqual({ kind: 'decoy' });
    expect(getReticle({ ...ready, isADS: true }, 0, false)).toMatchObject({ kind: 'aim', ads: true });
  });

  it('centers all modes on the pointer and restores canvas transforms and styles', () => {
    const ctx = createCanvas(120, 100).getContext('2d');
    const cursor = new Vector2(80, 40);
    const modes = [
      getReticle(ready, 0.1, false), getReticle(ready, 0.1, true),
      getReticle({ ...ready, ammo: 0 }, 0.1, false),
      getReticle({ ...ready, isReloading: true, reloadTimer: 1 }, 0.1, false),
    ];
    for (const mode of modes) {
      ctx.clearRect(0, 0, 120, 100);
      ctx.lineWidth = 4;
      drawReticle(ctx as unknown as CanvasRenderingContext2D, cursor, mode);
      expect(ctx.getImageData(80, 40, 1, 1).data[3]).toBeGreaterThan(220);
      expect(ctx.getImageData(20, 20, 1, 1).data[3]).toBe(0);
      expect(ctx.getTransform().e).toBe(0);
      expect(ctx.getTransform().f).toBe(0);
      expect(ctx.lineWidth).toBe(4);
    }
  });
});
