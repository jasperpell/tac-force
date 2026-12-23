import { describe, expect, it, vi } from 'vitest';
import { resolveWallContacts, wallContact } from '../BodyCollision';
import { Vector2 } from '../Vector2';

const vertical = { p1: new Vector2(0, 0), p2: new Vector2(0, 40) };
const horizontal = { p1: new Vector2(0, 0), p2: new Vector2(40, 0) };

describe('wall contacts', () => {
  it('ignores degenerate, distant and tangent segments, including at an endpoint', () => {
    expect(wallContact(1, 2, 5, { p1: vertical.p1, p2: vertical.p1 })).toBeNull();
    expect(wallContact(-20, 20, 5, vertical)).toBeNull();
    expect(wallContact(5, 20, 5, vertical)).toBeNull();
    expect(wallContact(-3, 44, 5, vertical)).toBeNull();
    expect(wallContact(-3, 44, 6, vertical)).toEqual({ x: 0, y: 40, distanceSq: 25 });
  });

  it('rejects placement on a segment without inventing a push direction for a centered body', () => {
    const body = { pos: new Vector2(0, 20), radius: 10 };
    expect(wallContact(0, 20, 10, vertical)).toEqual({ x: 0, y: 20, distanceSq: 0 });
    expect(resolveWallContacts(body, [vertical])).toBe(false);
    expect(body.pos).toEqual(new Vector2(0, 20));
  });

  it('resolves a corner one contact at a time and leaves the previous position intact', () => {
    const previous = new Vector2(5, 2);
    const body = { pos: previous, radius: 10 };
    expect(resolveWallContacts(body, [vertical, horizontal])).toBe(true);
    expect(body.pos).toEqual(new Vector2(10, 10));
    expect(previous).toEqual(new Vector2(5, 2));
    expect(resolveWallContacts(body, [vertical, horizontal])).toBe(false);
  });

  it('passes the contact point, outward normal and penetration depth to a moving door', () => {
    const map = { pushDoor: vi.fn() };
    const body = { pos: new Vector2(3, 44), radius: 10 };
    const door = { ...vertical, isDoor: true, id: 'seg_3' };
    expect(resolveWallContacts(body, [door, door], map)).toBe(true);
    expect(body.pos).toEqual(new Vector2(6, 48));
    expect(map.pushDoor).toHaveBeenCalledExactlyOnceWith(
      'seg_3', new Vector2(0.6, 0.8), 5, new Vector2(0, 40),
    );
  });
});
