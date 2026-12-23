import { describe, expect, it, vi } from 'vitest';

vi.mock('../../assets/3d-models/WeaponRegistry', () => ({
  getWeaponIdForSlot: (slot: 1 | 2) => (slot === 1 ? 'assault_rifle' : 'pistol'),
  weaponRegistry: {
    get: () => ({}),
    whenReady: async () => {},
  },
}));

import { Enemy } from '../Enemy';
import { Player } from '../Player';
import { Vector2 } from '../../engine/Vector2';

describe('Enemy', () => {
  it('abandons a lure for visual contact or a new sound and ignores it during combat', () => {
    const guard = new Enemy(100, 100, undefined, 'pistol', () => 0);
    const player = new Player(150, 100);
    const decoy = new Vector2(210, 200);
    guard.hearDecoy(decoy);
    expect(guard.investigateTarget).toEqual(decoy);
    guard.alertToGunshot(new Vector2(160, 120));
    expect(guard.investigateTarget).toEqual(new Vector2(160, 120));
    guard.update(1 / 60, [], player, [], 0, () => {});
    expect(guard.investigateTarget).toEqual(player.pos);
    guard.alertToGunshot(player.pos);
    guard.update(1 / 60, [], player, [], 1 / 60, () => {});
    expect(guard.awarenessState).toBe('engaged');
    guard.hearDecoy(decoy);
    expect(guard.investigateTarget).toEqual(player.pos);
  });

  it('raises visual suspicion during the gunshot investigation', () => {
    const enemy = new Enemy(100, 100);
    enemy.playerAngle = 0;
    enemy.dir = new Vector2(1, 0);

    const player = new Player(160, 100);
    enemy.alertToGunshot(new Vector2(160, 100), 0.35);
    const initialSuspicion = enemy.suspicionMeter;

    enemy.update(0.5, [], player, [], 1, () => {});
    expect(enemy.suspicionMeter).toBeGreaterThan(initialSuspicion);
  });

  it('investigates loud noises through a wall without spotting or firing', () => {
    const spotted = vi.fn();
    const shoot = vi.fn();
    const enemy = new Enemy(100, 100, spotted, 'assault_rifle', () => 0);
    const player = new Player(160, 100);
    const wall = { p1: new Vector2(130, 40), p2: new Vector2(130, 160) };
    enemy.alertToGunshot(player.pos);
    enemy.alertToGunshot(player.pos);
    enemy.alertTo(player.pos, 0.5);
    for (let i = 0; i < 60; i++) enemy.update(1 / 60, [wall], player, [], i / 60, shoot);
    expect(enemy.awarenessState).toBe('investigating');
    expect(enemy.pos.x).toBeGreaterThan(100);
    expect(spotted).not.toHaveBeenCalled();
    expect(shoot).not.toHaveBeenCalled();

    // Glass lets the guard confirm the target. Sustained sight only counts once.
    for (let i = 0; i < 20; i++) enemy.update(1 / 60, [{ ...wall, isWindow: true }], player, [], 1 + i / 60, shoot);
    expect(enemy.awarenessState).toBe('engaged');
    expect(spotted).toHaveBeenCalledTimes(1);
    expect(shoot).toHaveBeenCalled();
  });

  it('must physically turn toward a sound behind it to see the player', () => {
    const spotted = vi.fn();
    const shoot = vi.fn();
    const enemy = new Enemy(100, 100, spotted, 'assault_rifle', () => 0);
    const player = new Player(40, 100);
    enemy.alertToGunshot(player.pos, 1);
    enemy.update(1 / 60, [], player, [], 0, shoot);
    expect(enemy.dir.x).toBeGreaterThan(0.9);
    expect(spotted).not.toHaveBeenCalled();
    expect(shoot).not.toHaveBeenCalled();
    for (let i = 1; i < 60; i++) enemy.update(1 / 60, [], player, [], i / 60, shoot);
    expect(spotted).toHaveBeenCalledTimes(1);
  });

  it('waits for the gun to turn before opening fire on a peripheral target', () => {
    const enemy = new Enemy(100, 100, undefined, 'assault_rifle', () => 0);
    const player = new Player(140, 160);
    const shoot = vi.fn();
    enemy.alertToGunshot(player.pos, 1);
    enemy.update(1 / 60, [], player, [], 0, shoot);
    expect(enemy.awarenessState).toBe('engaged');
    expect(shoot).not.toHaveBeenCalled();
    for (let i = 1; i < 12; i++) enemy.update(1 / 60, [], player, [], i / 60, shoot);
    expect(shoot).toHaveBeenCalled();
  });

  it('tracks the last sighting instead of a silent player behind cover', () => {
    const spotted = vi.fn();
    const enemy = new Enemy(100, 100, spotted, 'assault_rifle', () => 0);
    const player = new Player(200, 100);
    const wall = { p1: new Vector2(150, -200), p2: new Vector2(150, 300) };
    enemy.alertToGunshot(player.pos, 1);
    enemy.update(1 / 60, [], player, [], 0, vi.fn());
    expect(spotted).toHaveBeenCalledTimes(1);

    player.pos.y = 250;
    const shoot = vi.fn();
    for (let i = 0; i < 45; i++) enemy.update(1 / 60, [wall], player, [], i / 60, shoot);
    expect(enemy.investigateTarget).toEqual(new Vector2(200, 100));
    expect(Math.abs(enemy.dir.y)).toBeLessThan(0.02);
    expect(shoot).not.toHaveBeenCalled();
    for (let i = 45; i < 110; i++) enemy.update(1 / 60, [wall], player, [], i / 60, shoot);
    expect(enemy.awarenessState).toBe('investigating');
    player.pos.y = 100;
    for (let i = 0; i < 30; i++) enemy.update(1 / 60, [], player, [], 2 + i / 60, shoot);
    expect(spotted).toHaveBeenCalledTimes(2);
  });

  it('cannot identify a hidden attacker by taking a hit or dying', () => {
    const spotted = vi.fn();
    const enemy = new Enemy(100, 100, spotted, 'assault_rifle', () => 0);
    enemy.takeDamage(10, new Vector2(1, 0));
    expect(enemy.awarenessState).toBe('investigating');
    expect(enemy.investigateTarget!.x).toBeLessThan(enemy.pos.x);
    enemy.takeDamage(100, new Vector2(1, 0));
    expect(enemy.isDead).toBe(true);
    expect(spotted).not.toHaveBeenCalled();
  });

  it('defaults to assault rifle stats', () => {
    const enemy = new Enemy(100, 100);
    expect(enemy.equippedWeaponId).toBe('assault_rifle');
    expect(enemy.ammo).toBe(30);
    expect(enemy.maxAmmo).toBe(30);
    expect(enemy.reserveAmmo).toBe(120);
    expect(enemy.fireRate).toBe(0.1);
    expect(enemy.reloadDuration).toBe(2.0);
  });

  it('configures pistol weapon stats when equipped with pistol', () => {
    const enemy = new Enemy(100, 100, undefined, 'pistol');
    expect(enemy.equippedWeaponId).toBe('pistol');
    expect(enemy.ammo).toBe(17);
    expect(enemy.maxAmmo).toBe(17);
    expect(enemy.reserveAmmo).toBe(51);
    expect(enemy.fireRate).toBe(0.14);
    expect(enemy.reloadDuration).toBe(1.8);
    expect(enemy.health).toBe(50);
  });
});
