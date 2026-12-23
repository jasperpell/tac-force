import { describe, expect, it } from 'vitest';
import { Map as Facility } from '../Map';
import { floorRandom } from '../RunCode';
import { Vector2 } from '../Vector2';

function fixture() {
  const map = new Facility(32, 32, floorRandom(0, 1));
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
