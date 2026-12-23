import { describe, expect, it } from 'vitest';
import { Map as Facility } from '../Map';
import { fixtureRandom } from './fixtureRandom';
import { Vector2 } from '../Vector2';

function fixture() {
  const map = new Facility(32, 32, fixtureRandom());
  const doors = map.getSegments().filter(segment => segment.isDoor);
  const door = doors[0];
  const id = door.doorId!;
  const center = door.p1.add(door.p2).mul(0.5);
  const axis = door.p2.sub(door.p1).normalize();
  const normal = new Vector2(-axis.y, axis.x);
  function advance(player: Vector2, frames = 120, hz = 60) {
    for (let i = 0; i < frames; i++) map.update(1 / hz, player);
  }
  return { map, doors, id, center, normal, advance };
}

describe('Door operation', () => {
  it.each([-1, 1])('swings away, clears the doorway and latches from side %i', side => {
    const { map, id, center, normal, advance } = fixture();
    const player = center.add(normal.mul(side * 20));
    expect(map.isPlayablePosition(center.x, center.y, 10)).toBe(false);
    map.interactDoorById(id, player.x, player.y);
    advance(player);
    expect(-side * map.getDoorAngle(id)).toBeGreaterThan(75 * Math.PI / 180);
    for (let offset = -24; offset <= 24; offset += 2) {
      const pos = center.add(normal.mul(offset));
      expect(map.isPlayablePosition(pos.x, pos.y, 10)).toBe(true);
    }
    map.interactDoorById(id, player.x, player.y);
    advance(player);
    expect(map.isDoorClosed(id)).toBe(true);
    expect(map.getDoorAngle(id)).toBe(0);
  });

  it('reverses both leaves of a double door when the other handle is used mid-swing', () => {
    const { map, doors, advance } = fixture();
    const left = doors.find(a => doors.some(b => a !== b && a.p2.distSq(b.p2) === 0))!;
    const right = doors.find(b => b !== left && b.p2.distSq(left.p2) === 0)!;
    const player = left.p2.add(new Vector2(0, 20));
    map.interactDoorById(left.doorId!, player.x, player.y);
    advance(player, 6);
    expect(map.getDoorAngle(left.doorId!)).toBeLessThan(-0.3);
    expect(map.getDoorAngle(right.doorId!)).toBeCloseTo(-map.getDoorAngle(left.doorId!));
    map.interactDoorById(right.doorId!, player.x, player.y);
    advance(player);
    expect(map.isDoorClosed(left.doorId!)).toBe(true);
    expect(map.isDoorClosed(right.doorId!)).toBe(true);
  });

  it('swings at the same rate at different simulation steps', () => {
    function angleAt(hz: number) {
      const { map, id, center, normal, advance } = fixture();
      const player = center.add(normal.mul(20));
      map.interactDoorById(id, player.x, player.y);
      advance(player, hz / 5, hz);
      return map.getDoorAngle(id);
    }
    expect(angleAt(30)).toBeCloseTo(angleAt(120), 8);
  });
});

describe('Door damage', () => {
  it.each([-1, 1])('keeps dents and detached wood in the moving frame from side %i', side => {
    const { map, id, center, normal, advance } = fixture();
    const player = center.add(normal.mul(side * 20));
    map.interactDoorById(id, player.x, player.y);
    advance(player, 5);
    const door = map.getRotatedDoorSegment(id)!;
    const axis = door.p2.sub(door.p1).normalize();
    const hit = door.p1.add(axis.mul(20));
    const direction = new Vector2(-axis.y, axis.x);
    expect(map.damageWallOrDoorSpot(door, hit, direction).punctured).toBe(false);

    const fragments = () => map.getSegments().filter(s => s.doorId === id);
    const vertices = fragments().flatMap(s => [s.p1, s.p2]);
    expect(vertices.some(p => p.dist(hit.add(direction)) < 0.001)).toBe(true);
    expect(vertices.every(p => Math.abs(p.sub(door.p1).dot(direction)) <= 1.001)).toBe(true);
    expect(map.getRotatedDoorSegment(id)!.p2.dist(door.p2)).toBeLessThan(0.001);

    // Hit the same spot again once the leaf has moved farther.
    advance(player);
    expect(Math.abs(map.getDoorAngle(id))).toBeGreaterThan(1.3);
    const hinge = map.doorHinges[id];
    const end = map.getRotatedDoorSegment(id)!.p2;
    const movedAxis = end.sub(hinge).normalize();
    const movedNormal = new Vector2(-movedAxis.y, movedAxis.x);
    const near = fragments().find(s => s.p1.dist(hinge) < 0.001)!;
    const result = map.damageWallOrDoorSpot(near, near.p2, movedNormal);
    expect(result.punctured).toBe(true);
    expect(result.detachedChunks.some(s => s.hasHandle && s.p2.dist(end) < 0.001)).toBe(true);
    expect(result.detachedChunks.every(s =>
      [s.p1, s.p2].every(p => Math.abs(p.sub(hinge).dot(movedNormal)) <= 1.001)
    )).toBe(true);
    expect(fragments().every(s => s.isBrokenDoor && !s.hasHandle && s.p2.dist(hinge) < 19)).toBe(true);
    expect(map.getDoorHandleWorldPos(id)).toBeNull();
    expect(map.isDoorClosed(id)).toBe(false);
  });

  it('keeps the handle on its original axis after a shot beside the latch', () => {
    const { map, doors, id, normal } = fixture();
    const expected = map.getDoorHandleWorldPos(id)!;
    const leaf = doors[0];
    const hit = leaf.p2.sub(leaf.p2.sub(leaf.p1).normalize());
    map.damageWallOrDoorSpot(leaf, hit, normal);
    expect(map.getDoorHandleWorldPos(id)).toEqual(expected);
    expect(map.getSegments().filter(s => s.doorId === id && s.hasHandle)).toHaveLength(1);
  });

  it('detaches the whole panel when the hinge itself is broken', () => {
    const { map, doors, id, normal } = fixture();
    const leaf = doors[0];
    map.damageWallOrDoorSpot(leaf, leaf.p1, normal);
    const first = map.getSegments().find(s => s.doorId === id && s.p1.distSq(leaf.p1) === 0)!;
    const second = map.damageWallOrDoorSpot(first, leaf.p1, normal);
    expect(second.punctured).toBe(true);
    expect(second.detachedChunks.some(chunk => chunk.hasHandle)).toBe(true);
    expect(map.getSegments().some(s => s.doorId === id)).toBe(false);
    expect(map.getDoorHandleWorldPos(id)).toBeNull();
  });

  it('does not transfer damage across the seam of a double door', () => {
    const { map, doors } = fixture();
    const left = doors.find(a => doors.some(b => a !== b && a.p2.distSq(b.p2) === 0))!;
    const right = doors.find(b => b !== left && b.p2.distSq(left.p2) === 0)!;
    for (const leaf of [left, right]) {
      const axis = leaf.p2.sub(leaf.p1).normalize();
      const hit = leaf.p2.sub(axis.mul(3));
      expect(map.damageWallOrDoorSpot(leaf, hit, new Vector2(-axis.y, axis.x)).punctured).toBe(false);
      expect(map.isDoorClosed(leaf.doorId!)).toBe(true);
    }
  });

  it('does not mistake the beginning of a new fragment for the beginning of the leaf', () => {
    const { map, doors, id, normal } = fixture();
    const first = doors[0];
    const axis = first.p2.sub(first.p1).normalize();
    map.damageWallOrDoorSpot(first, first.p1.add(axis.mul(4)), normal);
    const remainder = map.getRotatedDoorSegment(id)!;
    const next = map.damageWallOrDoorSpot(remainder, first.p1.add(axis.mul(22)), normal);
    expect(next.punctured).toBe(false);
    expect(map.getRotatedDoorSegment(id)).not.toBeNull();
  });
});
