import { describe, expect, it } from 'vitest';
import { GuardMemory } from '../GuardMemory';
import { Vector2 } from '../Vector2';

function guardAt(x: number) {
  return { pos: new Vector2(x, 10), isDead: false, playerAngle: 0, equippedWeaponId: 'pistol' as const };
}

describe('Last sightings', () => {
  it('freezes pose and alive state until the guard or the empty spot is visible', () => {
    const memory = new GuardMemory();
    const guard = guardAt(40);
    memory.update([guard], () => true);
    guard.pos.x += 200;
    guard.playerAngle = Math.PI;
    guard.isDead = true;
    memory.update([guard], () => false);
    expect(memory.get(guard)).toEqual(guardAt(40));
    memory.update([guard], point => point.x < 100);
    expect(memory.get(guard)).toBeUndefined();
    memory.update([guard], () => false);
    expect(memory.get(guard)).toBeUndefined();
    memory.update([guard], point => point.x > 100);
    expect(memory.get(guard)).toEqual(guard);
  });

  it('replaces a sighting on reacquisition without revealing a different guard', () => {
    const memory = new GuardMemory();
    const first = guardAt(50);
    const second = guardAt(120);
    const visible = (pos: Vector2) => pos.x < 100;
    memory.update([first, second], visible);
    expect(memory.get(second)).toBeUndefined();
    first.pos.x = 75;
    memory.update([first, second], visible);
    expect(memory.get(first)?.pos.x).toBe(75);
    expect(memory.get(second)).toBeUndefined();
  });

  it('only remembers evidence that has itself been observed', () => {
    const memory = new GuardMemory();
    const oldDrop = { pos: new Vector2(50, 50) };
    const newDrop = { pos: oldDrop.pos.clone() };
    memory.observeEvidence([oldDrop], () => true);
    memory.observeEvidence([oldDrop, newDrop], () => false);
    expect(memory.hasSeen(oldDrop)).toBe(true);
    expect(memory.hasSeen(newDrop)).toBe(false);
    memory.observeEvidence([newDrop], () => true);
    expect(memory.hasSeen(newDrop)).toBe(true);
  });
});
