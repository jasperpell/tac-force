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
  it('only takes a direct approach when the whole body clears walls and furniture', () => {
    const start = new Vector2(20, 20);
    const target = new Vector2(160, 20);
    const corner = { p1: new Vector2(50, 29), p2: new Vector2(50, 60) };
    const cabinet = { pos: new Vector2(110, 35), w: 20, h: 20 };
    expect(Pathfinder.canApproach(start, target, [corner], [], 10, 12)).toBe(false);
    expect(Pathfinder.canApproach(start, target, [], [cabinet], 10, 12)).toBe(false);
    expect(Pathfinder.canApproach(start, target, [], [], 10, 12)).toBe(true);
    const edge = { p1: new Vector2(160, 0), p2: new Vector2(160, 40) };
    expect(Pathfinder.canApproach(start, target, [edge], [], 10, 12)).toBe(true);
    expect(Pathfinder.canApproach(start, target, [edge], [], 10, 6)).toBe(false);
  });

  it('skirts furniture on the side that has space for both shoulders', () => {
    const start = new Vector2(20, 20);
    const goal = new Vector2(160, 20);
    const cabinets = [
      { pos: new Vector2(70, 20), w: 40, h: 20 },
      { pos: new Vector2(120, 20), w: 20, h: 20 },
    ];
    const wall = { p1: new Vector2(0, 0), p2: new Vector2(200, 0) };
    const path = Pathfinder.roomRoute(start, goal, [wall], cabinets, 10, 12)!;
    expect(path.at(-1)).toEqual(goal);
    expect(path.length).toBeGreaterThan(2);
    let previous = start;
    for (const corner of path) {
      if (corner !== path.at(-1)) expect(corner.y).toBeGreaterThanOrEqual(40);
      expect(Pathfinder.canApproach(previous, corner, [wall], cabinets, 10, 0)).toBe(true);
      previous = corner;
    }
  });

  it('leaves obstructed detours and closed doors to tile routing', () => {
    const start = new Vector2(20, 20);
    const goal = new Vector2(160, 20);
    const corridor = [0, 40].map(y => ({ p1: new Vector2(0, y), p2: new Vector2(200, y) }));
    const blocked = [{ pos: new Vector2(80, 20), w: 20, h: 20 }];
    const door = { p1: new Vector2(80, 0), p2: new Vector2(80, 40), isDoor: true };
    expect(Pathfinder.roomRoute(start, goal, corridor, blocked, 10, 12)).toBeNull();
    expect(Pathfinder.roomRoute(start, goal, [door], [], 10, 12)).toBeNull();
    expect(Pathfinder.roomRoute(start, goal, corridor, [], 10, 12)).toEqual([goal]);
  });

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

  it.each(['wall', 'window'])('routes around a %s reduced to short fragments and bullet holes', kind => {
    const map = makeMapStub();
    const wall = (start: number, end: number): LineSegment => ({
      p1: new Vector2(40, start), p2: new Vector2(40, end), isWindow: kind === 'window',
    });
    const fragments = [wall(0, 9), wall(19, 11), wall(21, 29), wall(40, 31)];
    const start = new Vector2(20, 20);
    const goal = new Vector2(60, 20);
    const detour = Pathfinder.findPath(start, goal, map, fragments);
    expect(detour).toEqual([new Vector2(20, 60), new Vector2(60, 60), goal]);
    expect(Pathfinder.findPath(goal, start, map, [...fragments, wall(40, 240)])).toEqual([]);
    expect(Pathfinder.findPath(start, goal, map, [fragments[0], fragments[3]])).toEqual([goal]);
  });

  it('checks the moving body against both sides of a breach, including angled chips', () => {
    const map = makeMapStub();
    const start = new Vector2(20, 20);
    const goal = new Vector2(20, 60);
    const fragments = [
      { p1: new Vector2(0, 40), p2: new Vector2(10, 40) },
      { p1: new Vector2(240, 40), p2: new Vector2(30, 40) },
    ];
    // Exact tangency is allowed by the guard's circle/segment collision response.
    expect(Pathfinder.findPath(start, goal, map, fragments, [], 10)).toEqual([goal]);
    expect(Pathfinder.findPath(start, goal, map, fragments, [], 10.01)).toEqual([]);
    fragments.push({ p1: new Vector2(10, 40), p2: new Vector2(11, 42) });
    expect(Pathfinder.findPath(start, goal, map, fragments)).toEqual([]);
    expect(Pathfinder.findPath(goal, start, map, fragments, [], 8)).toEqual([start]);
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
