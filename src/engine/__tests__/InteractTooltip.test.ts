import { describe, expect, it } from 'vitest';
import { getInteractTooltipLayout } from '../InteractTooltip';
import { Vector2 } from '../Vector2';

describe('Interaction tooltip layout', () => {
  const anchor = new Vector2(400, 300);

  it.each([80, 104])('keeps a 24 px line attached around a %i px wide prompt', width => {
    for (let degrees = 0; degrees < 360; degrees += 5) {
      const angle = degrees * Math.PI / 180;
      const away = new Vector2(Math.cos(angle), Math.sin(angle));
      const player = anchor.sub(away.mul(degrees % 10 === 0 ? 5 : 90));
      const { start, end, left, top } = getInteractTooltipLayout(anchor, player, width);
      const center = new Vector2(left + width / 2, top + 16);

      expect(start.dist(anchor)).toBeCloseTo(6);
      expect(end.dist(start)).toBeCloseTo(24);
      expect(end.sub(start).normalize().dot(away)).toBeCloseTo(1);
      expect(center.sub(end).normalize().dot(away)).toBeCloseTo(1);
      const edgeX = Math.abs(end.x - center.x) / (width / 2);
      const edgeY = Math.abs(end.y - center.y) / 16;
      expect(Math.max(edgeX, edgeY)).toBeCloseTo(1);
    }
  });

  it('places the prompt above the item when the player is exactly on it', () => {
    const { start, end, left, top } = getInteractTooltipLayout(anchor, anchor, 80);
    expect(start).toEqual(new Vector2(400, 294));
    expect(end).toEqual(new Vector2(400, 270));
    expect(left).toBe(360);
    expect(top).toBe(238);
  });
});
