import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LargeCabinet } from '../../entities/LargeCabinet';
import { Player } from '../../entities/Player';
import { Cash } from '../../entities/Cash';
import { weaponRegistry } from '../../assets/3d-models/WeaponRegistry';
import { SmallCabinet } from '../../entities/SmallCabinet';
import { Pathfinder } from '../Pathfinder';
import { fixtureRandom } from './fixtureRandom';
import { Enemy } from '../../entities/Enemy';
import { GunDrop } from '../../entities/GunDrop';
import { Medkit } from '../../entities/Medkit';
import { eventBus } from '../EventBus';
import { Game } from '../Game';
import { Vector2 } from '../Vector2';

// Exercise the simulation with the real weapon configs, without a browser or GPU.
vi.hoisted(() => {
  vi.stubGlobal('Image', class {
    onload?: () => void;
    set src(_url: string) { this.onload?.(); }
  });
  vi.stubGlobal('window', new EventTarget());
});
vi.mock('../RenderSystem', () => ({ RenderSystem: class {} }));

let game: Game;
const requestFrame = vi.fn((_callback: FrameRequestCallback) => 1);
const cancelFrame = vi.fn();
beforeEach(async () => {
  vi.stubGlobal('requestAnimationFrame', requestFrame.mockClear());
  vi.stubGlobal('cancelAnimationFrame', cancelFrame.mockClear());
  const canvas = Object.assign(new EventTarget(), { width: 800, height: 600 });
  game = new Game(canvas as HTMLCanvasElement);
  await game.weaponsReady;
  game.walls = [];
  vi.spyOn(game.map, 'getSegments').mockImplementation(() => game.walls);
  game.smallCabinets = [];
  game.largeCabinets = [];
  game.cashes = [];
  game.medkits = [];
  game.player = new Player(100, 100);
  game.extractionZone = { x: 700, y: 700, w: 56, h: 28, center: new Vector2(728, 714) };
  game.snapCameraToPlayer();
  game.inputManager.screenMousePos = new Vector2(700, 300);

  game.enemies = [];
});

afterEach(() => {
  game.stop();
  vi.restoreAllMocks();
});

describe('Run lifecycle', () => {
  it('releases gameplay input and freezes the floor as soon as cash is banked', async () => {
    game.start();
    await game.weaponsReady;
    game.player.pos = game.extractionZone.center.clone();
    game.player.money = 125;
    game.inputManager.input.w = true;
    const ended = vi.fn();
    const unsubscribe = eventBus.on('game:runEnded', ended);
    expect(game.tryInteract()).toBe(true);
    expect(game.runStatus).toBe('extracted');
    expect(game.inputManager.input.w).toBe(false);
    expect(cancelFrame).toHaveBeenCalledWith(1);
    const stats = game.getRunStats();
    const updateMap = vi.spyOn(game.map, 'update');
    game.update(1);
    game.start();
    await game.weaponsReady;
    expect(requestFrame).toHaveBeenCalledTimes(1);
    expect(updateMap).not.toHaveBeenCalled();
    expect(game.tryInteract()).toBe(false);
    expect(game.getRunStats()).toEqual(stats);
    expect(game.bankedCash).toBe(125);
    expect(ended).toHaveBeenCalledExactlyOnceWith({ outcome: 'extracted', stats });
    unsubscribe();
    // Enter on the focused results button must reach the browser.
    const enter = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Enter' });
    window.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(false);
  });

  it('stops catch-up ticks and frame scheduling when the death delay expires', async () => {
    game.start();
    await game.weaponsReady;
    game.player.takeDamage(100);
    game.update(0.64);
    expect(game.runStatus).toBe('playing');
    const update = vi.spyOn(game, 'update');
    const frame = requestFrame.mock.calls[0][0];
    frame(performance.now() + 200);
    expect(game.runStatus).toBe('dead');
    expect(update).toHaveBeenCalledTimes(1);
    expect(requestFrame).toHaveBeenCalledTimes(1);
    expect(game.bankedCash).toBe(0);
  });

  it('cancels a pending start and resumes with the correct scroll direction', async () => {
    game.start();
    game.pause();
    await game.weaponsReady;
    expect(requestFrame).not.toHaveBeenCalled();
    game.player.switchWeapon(2);
    game.start();
    await game.weaponsReady;
    game.canvas.dispatchEvent(Object.assign(new Event('wheel'), { deltaY: 1 }));
    expect(game.player.activeWeaponSlot).toBe(1);
    expect(requestFrame).toHaveBeenCalledTimes(1);
  });
});

describe('Exit bearing', () => {
  it('reports distance and direction from the player independently of the camera', () => {
    const navigation = vi.fn();
    const unsubscribe = eventBus.on('game:navigationChanged', navigation);
    const center = game.extractionZone.center;
    game.player.pos = center.add(new Vector2(-81, 0));
    game.update(1 / 60);
    expect(navigation).toHaveBeenLastCalledWith(expect.objectContaining({ bearing: 90, meters: 3, atExit: false }));
    const count = navigation.mock.calls.length;
    game.snapCameraToPlayer();
    game.update(1 / 60);
    expect(navigation).toHaveBeenCalledTimes(count);
    game.player.pos = center.add(new Vector2(80, -80));
    game.update(1 / 60);
    expect(navigation).toHaveBeenLastCalledWith(expect.objectContaining({ bearing: 225, meters: 3 }));
    game.player.pos = center.clone();
    game.update(1 / 60);
    expect(navigation).toHaveBeenLastCalledWith(expect.objectContaining({ atExit: true, meters: 0 }));
    unsubscribe();
  });
});

describe('Interaction prompts', () => {
  const tick = () => game.update(1 / 60);
  const finishPickup = () => {
    for (let i = 0; i < 60; i++) tick();
  };

  it('shows the closest usable item, skips a full-health kit and credits cash once', () => {
    const cash = new Cash(new Vector2(120, 100));
    game.cashes = [cash];
    game.medkits = [new Medkit(new Vector2(110, 100))];
    game.gunDrops = [new GunDrop(new Vector2(130, 100), weaponRegistry.get('pistol'))];
    tick();
    expect(game.interactions.target).toMatchObject({ kind: 'cash', label: 'Pick up' });
    expect(game.tryInteract()).toBe(true);
    expect(game.player.pickupAnim?.itemWorldPos).toEqual(cash.pos);
    expect(game.interactions.target).toBeNull();
    expect(game.tryInteract()).toBe(false);
    finishPickup();
    expect(game.player.money).toBe(cash.getValue());
    expect(game.interactions.target).toMatchObject({ kind: 'ammo', label: 'Pick up' });
    expect(game.tryInteract()).toBe(true);
    finishPickup();
    expect(game.player.getWeaponAmmo('pistol').reserve).toBe(85);
    expect(game.interactions.target?.kind).toBe('full');
    expect(game.tryInteract()).toBe(false);
  });

  it('shows Heal and reports the amount restored after pickup', () => {
    game.player.takeDamage(8);
    game.medkits = [new Medkit(new Vector2(114, 100))];
    tick();
    expect(game.interactions.target?.label).toBe('Heal');
    expect(game.tryInteract()).toBe(true);
    finishPickup();
    expect(game.player.health).toBe(100);
    expect(game.floatingTexts.some(text => text.text === '+8 HP')).toBe(true);
    expect(game.medkits).toHaveLength(0);
  });

  it.each([true, false])('hides prompts and proximity dots through a barrier (glass %s)', isWindow => {
    game.walls = [{ p1: new Vector2(115, 70), p2: new Vector2(115, 130), isWindow }];
    game.cashes = [new Cash(new Vector2(125, 100)), new Cash(new Vector2(78, 100))];
    tick();
    expect(game.interactions).toEqual({ nearby: [], target: null });
    expect(game.tryInteract()).toBe(false);
    game.walls = [];
    tick();
    expect(game.interactions.nearby).toEqual([game.cashes[0].pos]);
    expect(game.tryInteract()).toBe(true);
  });

  it('uses the visible handle even when another door is closer behind the player', () => {
    game.walls = [
      { id: 'rear', isDoor: true, p1: new Vector2(88, 64), p2: new Vector2(88, 104) },
      { id: 'front', isDoor: true, p1: new Vector2(132, 64), p2: new Vector2(132, 104) },
    ];
    tick();
    expect(game.interactions.target).toMatchObject({ label: 'Open', doorId: 'front' });
    vi.spyOn(game.map, 'isDoorClosed').mockReturnValue(false);
    tick();
    expect(game.interactions.target).toMatchObject({ label: 'Close', doorId: 'front' });
    expect(game.tryInteract()).toBe(true);
    expect(game.player.doorAnim?.doorId).toBe('front');
  });

  it('offers Extract even when facing away from the exit', () => {
    game.player.money = 500;
    game.player.pos = game.extractionZone.center.add(new Vector2(12, 0));
    tick();
    expect(game.interactions.target?.label).toBe('Extract');
    expect(game.tryInteract()).toBe(true);
    expect(game.bankedCash).toBe(500);
  });
});

describe('Close combat', () => {
  it.each([1, 2] as const)('hits a touching opponent before the muzzle in slot %i', slot => {
    game.player.switchWeapon(slot);
    game.player.adsProgress = 1;
    const near = new Enemy(120, 100);
    const far = new Enemy(180, 100);
    game.enemies = [far, near];
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    game.tryShoot(1);

    expect(near.health).toBe(50 - (slot === 1 ? 10 : 7));
    expect(far.health).toBe(50);
    expect(game.shotsHit).toBe(1);
    expect(game.bullets[0].targetPos.x).toBeCloseTo(110);
    expect(game.bullets[0].startPos.x).toBeLessThanOrEqual(110);
  });

  it('stops a shot at cover between the pivot and the muzzle', () => {
    game.player.adsProgress = 1;
    const target = new Enemy(125, 100);
    game.enemies = [target];
    game.walls = [{ p1: new Vector2(112, 50), p2: new Vector2(112, 150) }];
    game.tryShoot(1);
    expect(target.health).toBe(50);
    expect(game.shotsHit).toBe(0);
    expect(game.bullets[0].targetPos.x).toBeCloseTo(112);
    expect(game.bullets[0].startPos.x).toBeLessThan(112);
  });

  it('lets an engaged guard hit the player at touching distance too', () => {
    const guard = new Enemy(80, 100);
    guard.playerAngle = guard.gunAngle = 0;
    guard.dir = new Vector2(1, 0);
    guard.alertTo(game.player.pos, 1);
    game.enemies = [guard];
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    game.update(1 / 60);
    expect(guard.ammo).toBe(29);
    expect(game.player.health).toBe(92);
    expect(game.shotsHit).toBe(0);
  });

  it('ignores dead, off-axis and rear targets and keeps the normal tracer origin', () => {
    const dead = new Enemy(122, 100);
    dead.isDead = true;
    const distant = new Enemy(250, 100);
    game.enemies = [dead, new Enemy(80, 100), new Enemy(145, 111), distant];
    game.player.adsProgress = 1;
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    game.tryShoot(1);
    expect(distant.health).toBe(40);
    expect(game.bullets[0].startPos).toEqual(game.player.getGunTipPos());
    expect(game.bullets[0].targetPos.x).toBeCloseTo(240);
  });
});

describe('Facility placement', () => {
  it('keeps the exit clear and loot separated on previously obstructed layouts', async () => {
    for (const seed of [0, 3, 7, 9, 31, 38, 43, 55, 56, 68, 70, 91, 102, 112, 304, 481, 921, 930]) {
      game.stop();
      vi.spyOn(Math, 'random').mockImplementation(fixtureRandom(seed));
      game = new Game(game.canvas);
      await game.weaponsReady;
      const zone = game.extractionZone;
      const cabinets = [...game.smallCabinets, ...game.largeCabinets];
      const { x, y } = zone.center;
      expect(game.map.isPlayablePosition(x, y, game.player.radius, cabinets)).toBe(true);
      expect(zone.center.dist(game.player.pos)).toBeGreaterThan(8 * game.map.tileSize);
      expect(game.totalCash).toBeGreaterThan(0);
      expect(Pathfinder.findPath(game.player.pos, zone.center, game.map, game.walls, cabinets).length)
        .toBeGreaterThan(0);
      expect(game.walls.some(({ p1, p2 }) =>
        Math.max(p1.x, p2.x) > zone.x && Math.min(p1.x, p2.x) < zone.x + zone.w &&
        Math.max(p1.y, p2.y) > zone.y && Math.min(p1.y, p2.y) < zone.y + zone.h
      )).toBe(false);

      // No prop should have to jump sideways out of a wall on the first tick.
      for (const cabinet of cabinets) {
        const start = cabinet.pos.clone();
        const hw = cabinet.w / 2 + 2.01;
        const hh = cabinet.h / 2 + 2.01;
        expect(game.walls.some(({ p1, p2, isDoor }) =>
          isDoor && Math.max(p1.x, p2.x) > start.x - hw && Math.min(p1.x, p2.x) < start.x + hw &&
          Math.max(p1.y, p2.y) > start.y - hh && Math.min(p1.y, p2.y) < start.y + hh
        )).toBe(false);
        cabinet.resolveWalls(game.walls);
        expect(cabinet.pos.distSq(start)).toBeLessThan(0.0001);
      }
      for (const [i, cash] of game.cashes.entries()) {
        expect(game.cashes.slice(i + 1).every(other => other.pos.dist(cash.pos) >= 9)).toBe(true);
      }
    }
  });
});

describe('Body separation', () => {
  function stillGuard(x: number, y = 100) {
    const guard = new Enemy(x, y);
    vi.spyOn(guard, 'update').mockImplementation(() => {});
    game.enemies.push(guard);
    return guard;
  }
  const barrier = (x: number, from = 60) => ({ p1: new Vector2(x, from), p2: new Vector2(x, 140) });

  it('transfers the remaining push to the guard once the player reaches a wall', () => {
    const guard = stillGuard(112);
    game.walls = [barrier(88)];
    game.update(1 / 60);
    expect(game.player.pos.x).toBeCloseTo(98);
    expect(guard.pos.x).toBeCloseTo(118);
  });

  it('prevents an actor from being pressed into a cabinet after furniture has settled', () => {
    const guard = stillGuard(112);
    game.largeCabinets = [new LargeCabinet(70, 80, 20, 40)];
    game.update(1 / 60);
    expect(game.player.pos.x).toBeCloseTo(100);
    expect(guard.pos.x).toBeCloseTo(120);
  });

  it('keeps a guard off a corner even when its center ray misses the wall', () => {
    game.player.pos = new Vector2(200, 100);
    const stuck = stillGuard(100);
    const free = stillGuard(112);
    game.walls = [barrier(92, 106)];
    game.update(1 / 60);
    expect(stuck.pos.dist(game.walls[0].p1)).toBeCloseTo(10);
    expect(stuck.pos.dist(free.pos)).toBeCloseTo(20);
  });

  it('slides along the corridor when neither actor can move farther sideways', () => {
    const guard = stillGuard(116, 111);
    game.walls = [barrier(90), barrier(126)];
    game.update(1 / 60);
    expect(game.player.pos.x).toBeCloseTo(100);
    expect(guard.pos.x).toBeCloseTo(116);
    expect(guard.pos.y - game.player.pos.y).toBeCloseTo(12);
    expect(guard.pos.dist(game.player.pos)).toBeCloseTo(20);
  });

  it('settles a chain of three actors and leaves a defeated guard in place', () => {
    const middle = stillGuard(118);
    const last = stillGuard(136);
    const down = stillGuard(126);
    down.isDead = true;
    game.update(1 / 60);
    expect(middle.pos.dist(game.player.pos)).toBeCloseTo(20, 2);
    expect(middle.pos.dist(last.pos)).toBeCloseTo(20, 2);
    expect(down.pos).toEqual(new Vector2(126, 100));
  });

  it('separates exactly coincident actors along the free axis of a narrow passage', () => {
    const guard = stillGuard(100);
    game.walls = [barrier(90), barrier(110)];
    game.update(1 / 60);
    expect(guard.pos.x).toBeCloseTo(100);
    expect(game.player.pos.x).toBeCloseTo(100);
    expect(guard.pos.dist(game.player.pos)).toBeCloseTo(20);
  });
});

describe('Guard movement', () => {
  it('reaches an investigation target by walking around a riddled panel', () => {
    game.map.playBounds = { x: 0, y: 0, w: 6, h: 6 };
    const guard = new Enemy(20, 20, undefined, 'pistol');
    const target = new Vector2(60, 20);
    game.player.isDead = true;
    guard.alertTo(target, 0.5, 25);
    const fragments = [[0, 9], [11, 19], [21, 29], [31, 40]].map(([a, b]) => ({
      p1: new Vector2(40, a), p2: new Vector2(40, b),
    }));
    let crossing = 0;
    for (let tick = 0; tick < 60 * 20; tick++) {
      guard.update(1 / 60, fragments, game.player, [], tick / 60, () => {}, game.map);
      if (guard.pos.x >= 40 && !crossing) crossing = guard.pos.y;
    }
    expect(crossing).toBeGreaterThanOrEqual(40 + guard.radius - 0.01);
    expect(guard.pos.dist(target)).toBeLessThanOrEqual(12);
  });
});

describe('Camera and aim', () => {
  it('faces into the building and holds its bearing until pointer input', async () => {
    game.stop();
    game = new Game(game.canvas);
    await game.weaponsReady;
    const expected = [new Vector2(0, 1), new Vector2(-1, 0), new Vector2(0, -1), new Vector2(1, 0)];
    const forward = expected[game.map.spawnEdge];
    for (let i = 0; i < 5; i++) game.update(1 / 60);
    expect(game.player.dir.dot(forward)).toBeCloseTo(1);
    expect(game.cameraPos.add(new Vector2(400, 300))).toEqual(game.player.pos);
  });

  it('centers immediately on resize and drops stale pointer positions outside the canvas', () => {
    game.resize(1440, 900);
    expect(game.cameraZoom).toBe(3);
    expect(game.cameraPos.add(new Vector2(720, 450))).toEqual(game.player.pos);
    expect(game.inputManager.screenMousePos).toEqual(new Vector2(700, 300));
    game.resize(640, 360);
    expect(game.cameraZoom).toBe(1.5);
    expect(game.inputManager.screenMousePos).toBeNull();
    game.update(1 / 60);
    expect(game.cameraPos.add(new Vector2(320, 180))).toEqual(game.player.pos);
  });

  it('uses first-click coordinates on a CSS-scaled canvas without waiting for mousemove', async () => {
    game.start();
    await game.weaponsReady;
    Object.assign(game.canvas, {
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 400, height: 300 }),
    });
    game.canvas.dispatchEvent(Object.assign(new Event('mousedown'), { clientX: 310, clientY: 170, button: 2 }));
    game.update(1 / 60);
    expect(game.inputManager.screenMousePos).toEqual(new Vector2(600, 300));
    expect(game.inputManager.mousePos.x).toBeCloseTo(100 + 200 / game.cameraZoom);
    expect(game.inputManager.mousePos.y).toBe(100);
  });
});

describe('Trigger input', () => {
  beforeEach(async () => {
    Object.assign(game.canvas, {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    });
    game.start();
    await game.weaponsReady;
  });

  function key(value: string, ctrlKey = false) {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: value, ctrlKey });
    window.dispatchEvent(event);
    return event;
  }
  function press() {
    game.canvas.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0, clientX: 700, clientY: 300 }));
  }
  function release() {
    window.dispatchEvent(Object.assign(new Event('mouseup'), { button: 0 }));
  }
  function ticks(count: number) {
    for (let i = 0; i < count; i++) game.update(1 / 60);
  }

  it.each(['1', '2'])('fires a complete click between ticks with weapon %s at its original aim point', slot => {
    key(slot);
    press();
    release();
    game.canvas.dispatchEvent(Object.assign(new Event('mousemove'), { clientX: 400, clientY: 100 }));
    ticks(1);
    expect(game.shotsFired).toBe(1);
    expect(game.inputManager.mousePos.x).toBeGreaterThan(game.player.pos.x);
    ticks(18);
    expect(game.shotsFired).toBe(1);
    expect(game.inputManager.mousePos.y).toBeLessThan(game.player.pos.y);
  });

  it('requires a fresh press for each pistol shot and drops clicks during cooldown', () => {
    key('2');
    press();
    ticks(1);
    release();
    press();
    ticks(12);
    expect(game.shotsFired).toBe(1);
    release();
    press();
    ticks(30);
    expect(game.shotsFired).toBe(2);
  });

  it('keeps a held rifle on its configured six-tick cadence', () => {
    press();
    const shots = [];
    for (let i = 0; i < 120; i++) {
      const before = game.shotsFired;
      ticks(1);
      if (game.shotsFired > before) shots.push(i);
    }
    expect(shots).toEqual(Array.from({ length: 20 }, (_, index) => index * 6));
  });

  it('forgets a press on pause or when changing weapons', async () => {
    press();
    release();
    game.pause();
    game.start();
    await game.weaponsReady;
    ticks(1);
    expect(game.shotsFired).toBe(0);
    key('2');
    press();
    key('1');
    ticks(12);
    expect(game.shotsFired).toBe(0);
    release();
    press();
    ticks(1);
    expect(game.shotsFired).toBe(1);
  });

  it('does not replay pistol clicks made during a reload', () => {
    key('2');
    game.player.ammo--;
    key('r');
    expect(game.player.isReloading).toBe(true);
    press();
    release();
    ticks(Math.ceil(game.player.reloadDuration * 60) + 2);
    expect(game.player.isReloading).toBe(false);
    expect(game.shotsFired).toBe(0);
    expect(game.player.ammo).toBe(game.player.maxAmmo);
  });

  it('lets unbound keys and browser shortcuts through without gameplay side effects', () => {
    expect(key('j').defaultPrevented).toBe(false);
    expect(key('w', true).defaultPrevented).toBe(false);
    expect(key('2', true).defaultPrevented).toBe(false);
    game.canvas.dispatchEvent(Object.assign(new Event('wheel'), { deltaY: 1, ctrlKey: true }));
    expect(game.inputManager.input.w).toBe(false);
    expect(game.player.activeWeaponSlot).toBe(1);
    expect(key('w').defaultPrevented).toBe(true);
    window.dispatchEvent(Object.assign(new Event('keyup'), { key: 'w', ctrlKey: true }));
    expect(game.inputManager.input.w).toBe(false);
  });
});

describe('Sound warnings', () => {
  it('keeps a loud source beyond the screen even straight ahead in a clear corridor', () => {
    const pos = new Vector2(400, 100);
    eventBus.emit('sound:played', { pos, loudness: 1, type: 'gunshot' });
    expect(game.soundIndicator.flashes).toMatchObject([{ pos, type: 'gunshot' }]);
  });

  it('schedules delayed sounds before evaluating the view at playback', () => {
    const pos = new Vector2(140, 100);
    eventBus.emit('sound:played', { pos, loudness: 0.18, type: 'magDrop', delay: 0.4 });
    game.player.dir = new Vector2(-1, 0);
    game.soundIndicator.update(0.4);
    expect(game.soundIndicator.flashes).toMatchObject([{ pos, type: 'magDrop' }]);
  });
});

describe('Weapon placement', () => {
  it.each([1, 2] as const)('keeps the shot, flash and ejections on the near side of cover in slot %i', slot => {
    game.player.switchWeapon(slot);
    game.player.adsProgress = 1;
    game.walls = [{ p1: new Vector2(112, 60), p2: new Vector2(112, 140) }];
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    game.tryShoot(1);
    game.triggerReload();

    const tip = game.player.getGunTipPos();
    expect(tip.x).toBeCloseTo(110.5);
    expect(game.bullets[0].startPos).toEqual(tip);
    expect(game.muzzleFlashPos).toEqual(tip);
    expect(game.casings[0].pos.x).toBeGreaterThan(92);
    expect(game.casings[0].pos.x).toBeLessThan(game.magazines[0].pos.x);
    expect(game.magazines[0].pos.x).toBeLessThan(tip.x);
    expect(game.player.getFrontHandWorldPos().x).toBeLessThan(tip.x);
    game.player.gunAngle = Math.PI;
    game.update(1 / 60);
    expect(game.muzzleFlashTimer).toBeGreaterThan(0);
    expect(game.muzzleFlashPos).toEqual(tip);
  });

  it('uses the spread of the fired shot when it clips a corner', () => {
    game.player.adsProgress = 1;
    game.player.accuracyPenalty = Math.PI / 8;
    game.walls = [{ p1: new Vector2(116, 103), p2: new Vector2(116, 145) }];
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    game.tryShoot(1);
    expect(game.bullets[0].targetPos.x).toBeCloseTo(116);
    expect(game.player.getGunTipPos().x).toBeCloseTo(114.5);
    expect(game.muzzleFlashPos.x).toBeCloseTo(114.5);
  });

  it('fits an aiming guard to a tall cabinet and extends again when it moves away', () => {
    const guard = new Enemy(200, 100);
    guard.playerAngle = guard.gunAngle = 0;
    guard.awarenessState = 'investigating';
    guard.adsProgress = 1;
    vi.spyOn(guard, 'update').mockImplementation(() => {});
    game.enemies = [guard];
    const cabinet = new LargeCabinet(215, 80, 20, 40);
    game.largeCabinets = [cabinet];
    game.update(1 / 60);
    expect(guard.gunPose.pullBack).toBeGreaterThan(0);
    expect(guard.gunPose.scale).toBeLessThan(1);
    cabinet.pos.x += 50;
    game.update(1 / 60);
    expect(guard.gunPose).toEqual({ pullBack: 0, scale: 1 });
  });
});

describe('Physical reach', () => {
  const tick = () => game.update(1 / 60);
  const finishPickup = () => {
    for (let i = 0; i < 60; i++) tick();
  };

  it('follows the original stack as its cabinet moves until contact, then carries it away', () => {
    const shelf = new SmallCabinet(115, 90, 20, 20);
    const cash = new Cash(shelf.pos.clone());
    cash.setParentCabinet(shelf);
    game.smallCabinets = [shelf];
    game.cashes = [cash];
    tick();
    expect(game.tryInteract()).toBe(true);
    shelf.pos.x += 6;
    const other = new Cash(new Vector2(110, 100));
    game.cashes.push(other);
    tick();
    expect(game.player.pickupAnim?.itemWorldPos).toEqual(new Vector2(131, 100));
    for (let i = 0; i < 20 && !cash.isBeingPickedUp; i++) tick();
    expect(cash.isBeingPickedUp).toBe(true);
    expect(cash.pos).toEqual(new Vector2(131, 100));
    expect(cash.parentCabinet).toBeNull();
    game.inputManager.input.a = true;
    finishPickup();
    expect(game.player.money).toBe(cash.getValue());
    expect(game.cashes).toEqual([other]);
  });

  it('leaves a stack on its cabinet when the cabinet slides out of reach', () => {
    const shelf = new SmallCabinet(117, 90, 20, 20);
    const cash = new Cash(shelf.pos.clone());
    cash.setParentCabinet(shelf);
    game.smallCabinets = [shelf];
    game.cashes = [cash];
    tick();
    expect(game.tryInteract()).toBe(true);
    tick();
    shelf.pos.x += 10;
    tick();
    expect(game.player.isPickingUp()).toBe(false);
    shelf.pos.x -= 10;
    finishPickup();
    expect(game.player.money).toBe(0);
    expect(cash.parentCabinet).toBe(shelf);
    expect(cash.pos).toEqual(shelf.pos);
    expect(game.tryInteract()).toBe(true);
    finishPickup();
    expect(game.player.money).toBe(cash.getValue());
  });

  it('does not consume a kit through a door that closes while reaching', () => {
    game.player.takeDamage(40);
    game.medkits = [new Medkit(new Vector2(132, 100))];
    tick();
    expect(game.tryInteract()).toBe(true);
    tick();
    game.walls = [{ isDoor: true, p1: new Vector2(115, 80), p2: new Vector2(115, 120) }];
    tick();
    game.walls = [];
    finishPickup();
    expect(game.player.health).toBe(60);
    expect(game.medkits[0].isBeingPickedUp).toBe(false);
    expect(game.interactions.target).toMatchObject({ kind: 'heal', item: game.medkits[0] });
  });

  it('releases held loot without credit when killed before stowing it', () => {
    const cash = new Cash(new Vector2(132, 100));
    game.cashes = [cash];
    tick();
    expect(game.tryInteract()).toBe(true);
    for (let i = 0; i < 20 && !cash.isBeingPickedUp; i++) tick();
    expect(cash.isBeingPickedUp).toBe(true);
    game.player.takeDamage(100);
    tick();
    expect(cash.isBeingPickedUp).toBe(false);
    expect(cash.pos).toEqual(game.player.pos);
    expect(game.player.money).toBe(0);
  });

  it.each(['broken handle', 'distance', 'other guard', 'wall', 'clear'])(
    'only moves the door and alerts guards on a valid handle contact (%s)', reason => {
      const guard = new Enemy(170, 100);
      vi.spyOn(guard, 'update').mockImplementation(() => {});
      const alert = vi.spyOn(guard, 'alertTo');
      game.enemies = [guard];
      const door = {
        id: 'front', isDoor: true, hasHandle: true, p1: new Vector2(132, 64), p2: new Vector2(132, 104),
      };
      game.walls = [door];
      const interact = vi.spyOn(game.map, 'interactDoorById').mockImplementation(() => {});
      expect(game.tryInteract()).toBe(true);
      tick();
      expect(alert).not.toHaveBeenCalled();
      if (reason === 'broken handle') door.hasHandle = false;
      if (reason === 'distance') game.player.pos.x -= 6;
      if (reason === 'other guard') vi.spyOn(game.map, 'isDoorClosed').mockReturnValue(false);
      if (reason === 'wall') game.walls.push({ p1: new Vector2(115, 80), p2: new Vector2(115, 120) });
      if (reason === 'clear') {
        door.p1.y += 5;
        door.p2.y += 5;
      }
      finishPickup();
      expect(game.player.isOpeningDoor()).toBe(false);
      if (reason === 'clear') {
        expect(interact).toHaveBeenCalledExactlyOnceWith('front', 100, 100);
        expect(alert).toHaveBeenCalledExactlyOnceWith(new Vector2(132, 105), 0.14);
      } else {
        expect(interact).not.toHaveBeenCalled();
        expect(alert).not.toHaveBeenCalled();
      }
    },
  );

});
