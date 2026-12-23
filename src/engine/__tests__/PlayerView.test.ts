import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LargeCabinet } from '../../entities/LargeCabinet';
import { PlayerView } from '../PlayerView';
import { Vector2 } from '../Vector2';

function scene() {
  return {
    eye: new Vector2(80, 80), facing: 0, left: 20, top: 10, width: 120, height: 140,
    walls: [], wallsVersion: 1, cabinets: [new LargeCabinet(100, 60, 20, 40)],
  };
}

beforeEach(() => {
  vi.stubGlobal('Path2D', class {
    lineTo() {}
    closePath() {}
    moveTo() {}
    arc() {}
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('Exploration', () => {
  it('clips the memory mask to the viewport before painting the sight cone', () => {
    const view = new PlayerView(scene());
    const mask = {
      save: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(), fill: vi.fn(), restore: vi.fn(),
    };
    view.remember(mask as unknown as CanvasRenderingContext2D);
    expect(mask.rect).toHaveBeenCalledWith(20, 10, 120, 140);
    expect(mask.clip.mock.calls).toEqual([[], [view.polygon]]);
    expect(mask.fill).toHaveBeenCalledWith(view.cone);
    expect(mask.rect).toHaveBeenCalledBefore(mask.clip);
    expect(mask.clip).toHaveBeenCalledBefore(mask.fill);
    expect(mask.fill).toHaveBeenCalledBefore(mask.restore);
  });

  it('ignores offscreen items even inside the padded visibility polygon', () => {
    const view = new PlayerView(scene());
    const ctx = { isPointInPath: vi.fn(() => true) };
    const seen = (x: number, y: number) =>
      view.contains(ctx as unknown as CanvasRenderingContext2D, new Vector2(x, y));
    expect(seen(140, 80)).toBe(false);
    expect(seen(110, 150)).toBe(false);
    expect(seen(19, 80)).toBe(false);
    expect(seen(80, 9)).toBe(false);
    expect(ctx.isPointInPath).not.toHaveBeenCalled();
    expect(seen(139, 90)).toBe(true);
    expect(ctx.isPointInPath.mock.calls).toEqual([[view.cone, 139, 90], [view.polygon, 139, 90]]);
  });

  it('reuses a stationary view until the camera, player or map changes', () => {
    const s = scene();
    const view = new PlayerView(s);
    expect(view.matches({ ...s, eye: s.eye.clone() })).toBe(true);
    for (const change of [
      { left: 21 }, { top: 11 }, { width: 121 }, { height: 141 }, { facing: 0.1 },
      { eye: new Vector2(81, 80) }, { wallsVersion: 2 }, { wallsVersion: undefined }, { walls: [] },
      { cabinets: [] }, { cabinets: scene().cabinets },
    ]) {
      expect(view.matches({ ...s, ...change })).toBe(false);
    }
  });

  it('refreshes occlusion when a cabinet moves or changes shape without the player moving', () => {
    const s = scene();
    const view = new PlayerView(s);
    const cab = s.cabinets[0];
    cab.pos.x += 15;
    expect(view.matches(s)).toBe(false);
    cab.pos.x -= 15;
    expect(view.matches(s)).toBe(true);
    cab.dent(cab.localSegments[0], new Vector2(110, 60), new Vector2(0, 1));
    expect(view.matches(s)).toBe(false);
  });
});
