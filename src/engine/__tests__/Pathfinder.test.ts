import { describe, expect, it } from 'vitest';
import { Map as GameMap } from '../Map';
import { Pathfinder } from '../Pathfinder';
import type { LineSegment } from '../Raycaster';
import { Vector2 } from '../Vector2';

function makeMapStub() {
  const map = new GameMap(10, 10);
  map.tileSize = 40;
  map.playBounds = { x: 0, y: 0, w: 6, h: 6 };
  map.doorCurrentAngles = { d1: 0 };
  map.doorAngularVelocity = { d1: 0 };
  return map;
}

describe('Pathfinder', () => {
  it('routes around a solid wall through an open doorway gap', () => {
    const map = makeMapStub();
    // Vertical wall along x=80 from y=0 to y=200, leaving gap at y=200..240
    const walls: LineSegment[] = [
      { p1: new Vector2(80, 0), p2: new Vector2(80, 40), id: 'w1' },
      { p1: new Vector2(80, 40), p2: new Vector2(80, 80), id: 'w2' },
      { p1: new Vector2(80, 80), p2: new Vector2(80, 120), id: 'w3' },
      { p1: new Vector2(80, 120), p2: new Vector2(80, 160), id: 'w4' },
      { p1: new Vector2(80, 160), p2: new Vector2(80, 200), id: 'w5' },
    ];
    const path = Pathfinder.findPath(new Vector2(20, 20), new Vector2(140, 20), map, walls);
    expect(path.length).toBeGreaterThan(3);
    expect(path.some(p => p.y >= 200)).toBe(true);
    expect(path[path.length - 1].x).toBeCloseTo(140);
    expect(path[path.length - 1].y).toBeCloseTo(20);
  });

  it('paths through a closed door and identifies it with findBlockingClosedDoor', () => {
    const map = makeMapStub();
    const door: LineSegment = {
      p1: new Vector2(40, 0),
      p2: new Vector2(40, 40),
      id: 'd1',
      doorId: 'd1',
      isDoor: true,
    };
    const walls: LineSegment[] = [
      door,
      { p1: new Vector2(40, 40), p2: new Vector2(40, 240), id: 'w1' },
    ];

    const path = Pathfinder.findPath(new Vector2(20, 20), new Vector2(60, 20), map, walls);
    expect(path.length).toBeGreaterThan(0);

    const blocking = Pathfinder.findBlockingClosedDoor(
      new Vector2(20, 20),
      new Vector2(1, 0),
      30,
      walls,
      map
    );
    expect(blocking).toBe('d1');
  });

  it('returns an empty path when the goal is completely sealed', () => {
    const map = makeMapStub();
    const walls: LineSegment[] = [
      { p1: new Vector2(40, 0), p2: new Vector2(40, 240), id: 'w1' },
    ];
    const path = Pathfinder.findPath(new Vector2(20, 20), new Vector2(100, 20), map, walls);
    expect(path).toEqual([]);
  });

  it('counts a shared seam, corner or chipped vertex only once, in either direction', () => {
    const from = new Vector2(0, 40);
    const to = new Vector2(120, 40);
    const walls: LineSegment[] = [
      { p1: new Vector2(40, 0), p2: new Vector2(40, 40), id: 'one' },
      { p1: new Vector2(40, 40), p2: new Vector2(40, 80), id: 'two' },
      { p1: new Vector2(40, 40), p2: new Vector2(42, 41), isDoor: true },
    ];
    expect(Pathfinder.countObstructingWalls(from, to, walls)).toBe(1);
    expect(Pathfinder.countObstructingWalls(to, from, walls)).toBe(1);
    walls.push({ p1: new Vector2(80, 20), p2: new Vector2(80, 60) });
    expect(Pathfinder.countObstructingWalls(from, to, walls.reverse())).toBe(2);
  });

  it('counts solid walls and ignores windows in countObstructingWalls', () => {
    const walls: LineSegment[] = [
      { p1: new Vector2(40, 0), p2: new Vector2(40, 40), id: 'solid' },
      { p1: new Vector2(80, 0), p2: new Vector2(80, 40), id: 'win', isWindow: true },
    ];
    expect(Pathfinder.countObstructingWalls(new Vector2(0, 20), new Vector2(120, 20), walls)).toBe(1);
  });
});
