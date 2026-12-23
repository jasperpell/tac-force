import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eventBus } from '../../engine/EventBus';

vi.mock('../../assets/3d-models/WeaponRegistry', () => {
  const assaultRifle = {
    config: {
      id: 'assault_rifle',
      displayName: 'Assault Rifle',
      render: {
        abovePivot: [0, 0],
        scale: 1,
        lengthScale: 1,
        gunLength: 20,
        sideAspect: 0.33,
        sourceWidth: 100,
        sourceHeight: 50,
      },
      stats: {
        magSize: 30,
        reserve: 120,
        fireRate: 0.1,
        reloadDuration: 2,
        fireMode: 'auto',
        damage: 10,
        bulletSpeed: 6000,
        knockback: 60,
        alertRadius: 400,
        recoil: 1,
        accuracySpread: 1,
      },
      hudSlot: 1,
    },
    aboveImage: {},
    sideImage: {},
  };

  const pistol = {
    config: {
      id: 'pistol',
      displayName: 'Pistol',
      render: {
        abovePivot: [0, 0],
        scale: 1,
        lengthScale: 1,
        gunLength: 19,
        sideAspect: 0.5,
        sourceWidth: 100,
        sourceHeight: 50,
      },
      stats: {
        magSize: 17,
        reserve: 51,
        fireRate: 0.14,
        reloadDuration: 1.8,
        fireMode: 'semi',
        damage: 7,
        bulletSpeed: 3800,
        knockback: 35,
        alertRadius: 320,
        recoil: 0.55,
        accuracySpread: 1.75,
      },
      hudSlot: 2,
    },
    aboveImage: {},
    sideImage: {},
  };

  return {
    getWeaponIdForSlot: (slot: 1 | 2) => (slot === 1 ? 'assault_rifle' : 'pistol'),
    weaponRegistry: {
      get: (id: string) => (id === 'pistol' ? pistol : assaultRifle),
      whenReady: async () => {},
    },
  };
});

import { Player } from '../Player';
import { Vector2 } from '../../engine/Vector2';
import type { Map as GameMap } from '../../engine/Map';

describe('Player', () => {
  beforeEach(() => {
    eventBus.clear();
  });

  it('credits dropped assault rifle ammo to slot 1 even while holding the pistol', () => {
    const player = new Player(100, 100);
    player.switchWeapon(2);
    expect(player.equippedWeaponId).toBe('pistol');
    expect(player.getWeaponAmmo('pistol').reserve).toBe(51);
    expect(player.getWeaponAmmo('assault_rifle').reserve).toBe(120);

    player.pickupDroppedAssaultRifle();

    expect(player.getWeaponAmmo('pistol').reserve).toBe(51);
    expect(player.getWeaponAmmo('assault_rifle').reserve).toBe(180);
  });

  it('emits weapon:reloaded without re-emitting weapon:reloadRequested on finish', () => {
    const player = new Player(100, 100);
    let reloadRequestedCount = 0;
    let reloadedCount = 0;
    eventBus.on('weapon:reloadRequested', () => reloadRequestedCount++);
    eventBus.on('weapon:reloaded', () => reloadedCount++);

    player.ammo = 10;
    expect(player.reload()).toBe(true);
    player.update(
      2.5,
      { w: false, a: false, s: false, d: false, rightClick: false },
      new Vector2(200, 100),
      [],
      0,
      {} as GameMap
    );

    expect(player.ammo).toBe(30);
    expect(player.reserveAmmo).toBe(100);
    expect(reloadedCount).toBe(1);
    expect(reloadRequestedCount).toBe(0);
  });

  it('emits player:died exactly once at zero health and locks out actions', () => {
    const player = new Player(100, 100);
    let diedCount = 0;
    eventBus.on('player:died', () => diedCount++);

    player.takeDamage(60);
    expect(player.isDead).toBe(false);
    expect(diedCount).toBe(0);

    player.takeDamage(60);
    expect(player.health).toBe(0);
    expect(player.isDead).toBe(true);
    expect(diedCount).toBe(1);

    player.takeDamage(20);
    expect(diedCount).toBe(1);
    expect(player.heal(50)).toBe(false);
    expect(player.shoot(10, 0)).toBe(false);
    expect(player.reload()).toBe(false);
  });

  it('heals up to maxHealth and returns false when already full', () => {
    const player = new Player(100, 100);
    expect(player.heal(20)).toBe(false);
    player.takeDamage(50);
    expect(player.heal(35)).toBe(true);
    expect(player.health).toBe(85);
    expect(player.heal(35)).toBe(true);
    expect(player.health).toBe(100);
  });
});
