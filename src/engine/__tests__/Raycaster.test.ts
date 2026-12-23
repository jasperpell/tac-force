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

describe('Raycaster.getBoundingBoxSegments', () => {
  it('returns the 4 edge segments forming the closed rectangle', () => {
    const edges = Raycaster.getBoundingBoxSegments(-10, 20, 30, 50);
    expect(edges).toHaveLength(4);

    const edgeKeys = edges.map(e => `${e.p1.x},${e.p1.y}->${e.p2.x},${e.p2.y}`);
    expect(edgeKeys).toEqual([
      '-10,20->30,20',
      '30,20->30,50',
      '30,50->-10,50',
      '-10,50->-10,20'
    ]);
  });
});

describe('Raycaster.cullSegmentsToRadius', () => {
  const origin = new Vector2(100, 100);
  const radius = 50;

  it('keeps segments strictly inside, crossing the boundary, and touching the boundary', () => {
    const inside = { id: 'inside', p1: new Vector2(90, 90), p2: new Vector2(110, 110) };
    const crossingEndpoint = { id: 'cross-end', p1: new Vector2(140, 100), p2: new Vector2(180, 100) };
    const spanningAcross = { id: 'span', p1: new Vector2(0, 100), p2: new Vector2(250, 100) };
    const touching = { id: 'touch', p1: new Vector2(150, 80), p2: new Vector2(150, 120) };
    const outsideX = { id: 'out-x', p1: new Vector2(151, 90), p2: new Vector2(200, 110) };
    const outsideY = { id: 'out-y', p1: new Vector2(80, 20), p2: new Vector2(120, 49) };

    const kept = Raycaster.cullSegmentsToRadius(
      [inside, crossingEndpoint, spanningAcross, touching, outsideX, outsideY],
      origin,
      radius
    );

    expect(kept.map(s => s.id)).toEqual(['inside', 'cross-end', 'span', 'touch']);
  });

  it('returns an empty list for a negative radius', () => {
    const spanning = { p1: new Vector2(-100, 0), p2: new Vector2(100, 0) };
    expect(Raycaster.cullSegmentsToRadius([spanning], new Vector2(0, 0), -5)).toEqual([]);
  });
});

describe('Raycaster.getVisibilityPolygon', () => {
  const bounds = { minX: -100, minY: -100, maxX: 100, maxY: 100 };

  it('deduplicates near-duplicate endpoints using quantized 0.1px keys', () => {
    const origin = new Vector2(0, 0);
    const segA = { p1: new Vector2(50, -20), p2: new Vector2(50, 0) };
    const segBNearDup = { p1: new Vector2(50.02, -0.02), p2: new Vector2(50.02, 20) };
    const segBSeparate = { p1: new Vector2(51, 0), p2: new Vector2(51, 20) };

    const polyNear = Raycaster.getVisibilityPolygon(origin, [segA, segBNearDup], { bounds });
    const polySeparate = Raycaster.getVisibilityPolygon(origin, [segA, segBSeparate], { bounds });

    // 4 box corners + 3 unique segment endpoints = 7 points * 3 rays = 21 vertices
    expect(polyNear).toHaveLength(21);
    // 4 box corners + 4 unique segment endpoints = 8 points * 3 rays = 24 vertices
    expect(polySeparate).toHaveLength(24);
  });

  it('closes cleanly onto bounds even when there are no obstacle segments', () => {
    const rect = { minX: -50, minY: -40, maxX: 50, maxY: 40 };
    const poly = Raycaster.getVisibilityPolygon(new Vector2(0, 0), [], { bounds: rect });

    // 4 corners * 3 rays
    expect(poly).toHaveLength(12);
    for (const v of poly) {
      const onXEdge = Math.abs(Math.abs(v.x) - 50) < 1e-6;
      const onYEdge = Math.abs(Math.abs(v.y) - 40) < 1e-6;
      expect(onXEdge || onYEdge).toBe(true);
      expect(Math.abs(v.x)).toBeLessThanOrEqual(50 + 1e-6);
      expect(Math.abs(v.y)).toBeLessThanOrEqual(40 + 1e-6);
    }
  });

  it('culls segments beyond maxRadius before casting rays and still keeps bounds', () => {
    const origin = new Vector2(0, 0);
    const nearSeg = { p1: new Vector2(30, -10), p2: new Vector2(30, 10) };
    const farSeg = { p1: new Vector2(200, -40), p2: new Vector2(200, 40) };

    // Without bounds, far-only segments are culled out completely
    expect(Raycaster.getVisibilityPolygon(origin, [farSeg], { maxRadius: 50 })).toEqual([]);

    // With both maxRadius and bounds, farSeg is ignored while bounds still closes the polygon
    const withBoth = Raycaster.getVisibilityPolygon(origin, [nearSeg, farSeg], {
      maxRadius: 50,
      bounds
    });
    const nearOnly = Raycaster.getVisibilityPolygon(origin, [nearSeg], { bounds });

    expect(withBoth).toHaveLength(nearOnly.length);
    for (let i = 0; i < withBoth.length; i++) {
      expect(withBoth[i].x).toBeCloseTo(nearOnly[i].x);
      expect(withBoth[i].y).toBeCloseTo(nearOnly[i].y);
    }
  });
});
