import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { weaponRegistry } from '../../assets/3d-models/WeaponRegistry';
import { Cash } from '../../entities/Cash';
import { Enemy } from '../../entities/Enemy';
import { GunDrop } from '../../entities/GunDrop';
import { Medkit } from '../../entities/Medkit';
import { LargeCabinet } from '../../entities/LargeCabinet';
import { SmallCabinet } from '../../entities/SmallCabinet';
import { Player } from '../../entities/Player';
import { eventBus } from '../EventBus';
import { Game } from '../Game';
import { Pathfinder } from '../Pathfinder';
import { Map as Facility } from '../Map';
import { floorRandom } from '../RunCode';
import { Vector2 } from '../Vector2';

// Exercise the simulation with the real weapon configs, without a browser or GPU.
vi.hoisted(() => {
  vi.stubGlobal('Image', class {
    onload?: () => void;
    set src(_url: string) { this.onload?.(); }
  });
  vi.stubGlobal('window', new EventTarget());
});
vi.mock('../RenderSystem', () => ({ RenderSystem: class { render() {} } }));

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

describe('Facility placement', () => {
  it('keeps the exit clear and loot separated on previously obstructed layouts', async () => {
    for (const seed of [0, 3, 7, 9, 31, 38, 43, 55, 56, 68, 70, 91, 102, 112, 304, 481, 921, 930]) {
      game.stop();
      game = new Game(game.canvas, { seed });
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
  it('walks all the way to a distant audible decoy, searches and returns to patrol', () => {
    game.map.playBounds = { x: 0, y: 0, w: 10, h: 10 };
    const guard = new Enemy(50, 50, undefined, 'pistol', () => 0);
    const target = new Vector2(194, 158); // 180 px, the outer edge of the hearing radius.
    game.player.isDead = true;
    const shoot = vi.fn();
    let arrived = 0;
    for (let tick = 0; tick < 60 * 16; tick++) {
      if (tick === 0 || tick === 120 || tick === 240) guard.hearDecoy(target);
      guard.update(1 / 60, [], game.player, [], tick / 60, shoot, game.map);
      expect(guard.suspicionMeter).toBeLessThanOrEqual(0.3);
      if (guard.pos.dist(target) <= 12 && !arrived) {
        arrived = tick;
        expect(guard.awarenessState).toBe('investigating');
      }
      if (tick === 60 * 10) {
        expect(guard.pos.dist(target)).toBeLessThanOrEqual(12);
        expect(guard.awarenessState).toBe('investigating');
      }
    }
    expect(arrived).toBeGreaterThan(0);
    expect(guard.awarenessState).toBe('idle');
    expect(guard.investigateTarget).toBeNull();
    expect(shoot).not.toHaveBeenCalled();
  });

  it('walks past a cabinet along a wall without shoving the cabinet down the hall', () => {
    const guard = new Enemy(271, 97, undefined, 'pistol', () => 0);
    const cabinet = new LargeCabinet(300, 82, 40, 20);
    const start = cabinet.pos.clone();
    const walls = [{ p1: new Vector2(240, 80), p2: new Vector2(400, 80) }];
    const target = new Vector2(385, 109);
    game.player.isDead = true;
    guard.hearDecoy(target);
    for (let tick = 0; tick < 60 * 8; tick++) {
      guard.update(1 / 60, walls, game.player, [cabinet], tick / 60, () => {}, game.map);
      cabinet.update(1 / 60, walls, guard);
      expect(guard.pos.y).toBeGreaterThanOrEqual(90);
    }
    expect(cabinet.pos).toEqual(start);
    expect(guard.pos.dist(target)).toBeLessThanOrEqual(12);
  });

  it('inspects a decoy on a low cabinet from its edge', () => {
    const guard = new Enemy(40, 100, undefined, 'pistol', () => 0);
    const cabinet = new SmallCabinet(100, 90, 40, 20);
    const start = cabinet.pos.clone();
    const target = new Vector2(132, 100);
    game.map.playBounds = { x: 0, y: 0, w: 6, h: 6 };
    game.player.isDead = true;
    guard.hearDecoy(target);
    for (let tick = 0; tick < 60 * 5; tick++) {
      guard.update(1 / 60, [], game.player, [], tick / 60, () => {}, game.map, [cabinet]);
      cabinet.update(1 / 60, [], guard);
    }
    expect(cabinet.pos).toEqual(start);
    expect(guard.pos.x).toBeGreaterThanOrEqual(89);
    expect(guard.pos.x).toBeLessThanOrEqual(90);
    expect(guard.awarenessState).toBe('investigating');
  });

  it.each([40, 200])('chooses a reachable detour or inspects the near side of a %i px window', height => {
    game.map.playBounds = { x: 0, y: 0, w: 6, h: 6 };
    const guard = new Enemy(20, 20, undefined, 'pistol', () => 0);
    game.player.isDead = true;
    const glass = [{ p1: new Vector2(40, 0), p2: new Vector2(40, height), isWindow: true }];
    const goal = new Vector2(60, 20);
    guard.hearDecoy(goal);
    for (let tick = 0; tick < 60 * 6; tick++) {
      guard.update(1 / 60, glass, game.player, [], tick / 60, () => {}, game.map);
    }
    if (height === 40) {
      expect(guard.pos.dist(goal)).toBeLessThanOrEqual(12);
    } else {
      expect(guard.pos.x).toBeGreaterThan(27);
      expect(guard.pos.x).toBeLessThanOrEqual(30);
      expect(guard.pos.y).toBeCloseTo(20);
    }
  });

  it('gives up on an inaccessible decoy without crossing glass', () => {
    game.map.playBounds = { x: 0, y: 0, w: 6, h: 6 };
    const guard = new Enemy(20, 20, undefined, 'pistol', () => 0);
    game.player.isDead = true;
    const glass = [{ p1: new Vector2(40, 0), p2: new Vector2(40, 240), isWindow: true }];
    guard.hearDecoy(new Vector2(190, 20));
    for (let tick = 0; tick < 60 * 13; tick++) {
      guard.update(1 / 60, glass, game.player, [], tick / 60, () => {}, game.map);
    }
    expect(guard.pos.x).toBeLessThanOrEqual(30);
    expect(guard.awarenessState).toBe('idle');
  });

  it('reaches an investigation target by walking around a riddled panel', () => {
    game.map.playBounds = { x: 0, y: 0, w: 6, h: 6 };
    const guard = new Enemy(20, 20, undefined, 'pistol', () => 0);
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

describe('Door traversal', () => {
  it('lets the player open the starting door and walk straight through', async () => {
    game.stop();
    game = new Game(game.canvas, { seed: 0 });
    await game.weaponsReady;
    game.enemies = [];
    const door = game.walls.find(wall => wall.isDoor)!;
    const center = door.p1.add(door.p2).mul(0.5);
    const forward = game.player.dir;
    game.player.pos = center.sub(forward.mul(20));
    game.snapCameraToPlayer();
    game.update(1 / 60);
    expect(game.interactions.target).toMatchObject({ kind: 'door', label: 'Open door' });
    expect(game.tryInteract()).toBe(true);
    for (let i = 0; i < 60; i++) game.update(1 / 60);
    game.inputManager.input.w = true;
    for (let i = 0; i < 36; i++) game.update(1 / 60);
    expect(game.player.pos.sub(center).dot(forward)).toBeGreaterThan(game.player.radius);
  });
});

describe('Replaying a run', () => {
  it('rebuilds the same floor and patrols without depending on global randomness', async () => {
    async function snapshot(seed: number, floor: number) {
      game.stop();
      game = new Game(game.canvas, { seed, floor });
      await game.weaponsReady;
      const start = {
        walls: game.walls,
        cabinets: game.map.smallCabinetsData,
        exit: game.extractionZone,
        cash: game.cashes.map(c => [c.pos, c.billCount, c.rotation]),
        kits: game.medkits.map(kit => [kit.pos, kit.rotation]),
        guards: game.enemies.map(e => [e.pos.clone(), e.playerAngle, e.equippedWeaponId]),
      };
      for (let i = 0; i < 8; i++) game.update(1 / 60);
      const patrols = game.enemies.map(e => [e.pos.clone(), e.playerAngle]);
      return { start, patrols };
    }

    const original = await snapshot(0, 1);
    expect((await snapshot(0, 2)).start.walls).not.toEqual(original.start.walls);
    expect((await snapshot(1, 1)).start.walls).not.toEqual(original.start.walls);
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    expect(await snapshot(0, 1)).toEqual(original);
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

  it('keeps aim on leaving the canvas and hides stale pointers on pause', () => {
    press();
    release();
    expect(game.inputManager.pointerOverCanvas).toBe(true);
    game.canvas.dispatchEvent(new Event('mouseleave'));
    expect(game.inputManager.pointerOverCanvas).toBe(false);
    expect(game.inputManager.screenMousePos).toEqual(new Vector2(700, 300));
    game.canvas.dispatchEvent(Object.assign(new Event('mousemove'), { clientX: 625, clientY: 270 }));
    expect(game.inputManager.pointerOverCanvas).toBe(true);
    game.pause();
    expect(game.inputManager.pointerOverCanvas).toBe(false);
  });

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

describe('Presentation settings', () => {
  it('keeps the camera steady and passes reduced flashes to the renderer without changing damage', () => {
    const render = vi.fn();
    Object.assign(game.renderSystem, { render });
    game.applySettings({ volume: 100, muted: false, cameraShake: false, reducedFlashes: true, dynamicReticle: true });
    game.player.takeDamage(20, new Vector2(160, 100));
    expect(game.cameraShake).toBeGreaterThan(0);
    game.render(1);
    const [frame] = render.mock.calls[0];
    expect(frame.cameraPos).toEqual(game.cameraPos);
    expect(frame.reducedFlashes).toBe(true);
    expect(frame.damageIndicators).toHaveLength(1);
    expect(frame.player.health).toBe(80);
  });
});

describe('Floor deployment', () => {
  function key(value: string, props = {}) {
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: value, ...props }));
  }

  it('draws the ready room on load, resize and resume without advancing patrols or time', async () => {
    const draw = vi.spyOn(game.renderSystem, 'render');
    const simulate = vi.spyOn(game, 'update');
    game.start();
    await game.weaponsReady;
    expect(draw).toHaveBeenCalledTimes(1);
    game.resize(1060, 540);
    game.pause();
    key('w');
    game.start();
    await game.weaponsReady;
    expect(draw).toHaveBeenCalledTimes(3);
    key('m');
    key('Escape');
    key('w', { repeat: true });
    key('r', { ctrlKey: true });
    game.canvas.dispatchEvent(Object.assign(new Event('wheel'), { deltaY: 1, ctrlKey: true }));
    expect(game.inputManager.awaitingAction).toBe(true);
    expect(simulate).not.toHaveBeenCalled();
    expect(requestFrame).not.toHaveBeenCalled();
    expect(game.getRunStats().runTime).toBe(0);
    expect(game.inputManager.input.w).toBe(false);
  });

  it('uses the first movement and resumes an active floor without waiting a second time', async () => {
    const deployed = vi.fn();
    const unsubscribe = eventBus.on('game:deployed', deployed);
    try {
      game.start();
      await game.weaponsReady;
      key('w');
      key('d');
      expect(game.inputManager.awaitingAction).toBe(false);
      expect(requestFrame).toHaveBeenCalledTimes(1);
      requestFrame.mock.calls[0][0](performance.now() + 25);
      expect(game.player.pos.x).toBeGreaterThan(100);
      expect(game.player.pos.y).toBeLessThan(100);
      game.pause();
      const before = requestFrame.mock.calls.length;
      game.start();
      await game.weaponsReady;
      expect(requestFrame).toHaveBeenCalledTimes(before + 1);
      expect(deployed).toHaveBeenCalledTimes(1);
    } finally {
      unsubscribe();
    }
  });

  it.each(['q', 'e', 'r', '1', '2'])('starts immediately on the %s action', async action => {
    game.start();
    await game.weaponsReady;
    key(action);
    expect(game.inputManager.awaitingAction).toBe(false);
    expect(requestFrame).toHaveBeenCalledTimes(1);
  });
});

describe('Run lifecycle', () => {
  it('releases gameplay input and freezes the floor as soon as cash is banked', async () => {
    game.start();
    await game.weaponsReady;
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'w' }));
    game.player.pos = game.extractionZone.center.clone();
    game.player.money = 125;
    game.timesSpotted = 1;
    expect(game.inputManager.input.w).toBe(true);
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
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'w' }));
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
    expect(navigation).toHaveBeenLastCalledWith(expect.objectContaining({ bearing: 90, tiles: 3, atExit: false }));
    const count = navigation.mock.calls.length;
    game.snapCameraToPlayer();
    game.update(1 / 60);
    expect(navigation).toHaveBeenCalledTimes(count);
    game.player.pos = center.add(new Vector2(80, -80));
    game.update(1 / 60);
    expect(navigation).toHaveBeenLastCalledWith(expect.objectContaining({ bearing: 225, tiles: 3 }));
    game.player.pos = center.clone();
    game.update(1 / 60);
    expect(navigation).toHaveBeenLastCalledWith(expect.objectContaining({ atExit: true, tiles: 0 }));
    unsubscribe();
  });
});

describe('Map waypoints', () => {
  it('keeps a fixed world position and updates the HUD independently of the exit', () => {
    const exit = game.getNavigation();
    const target = new Vector2(180, 100);
    const events = vi.fn();
    const unsubscribe = eventBus.on('game:navigationChanged', events);
    game.setWaypoint(target);
    target.x += 200;
    expect(game.getNavigation()).toEqual({ ...exit, waypoint: { tiles: 2, bearing: 90 } });
    game.update(1 / 60);
    expect(events).toHaveBeenCalledTimes(1);
    game.player.pos.x += 45;
    game.update(1 / 60);
    expect(game.getNavigation().waypoint).toEqual({ tiles: 1, bearing: 90 });
    game.player.pos.x += 3;
    game.update(1 / 60);
    expect(game.waypoint).toBeNull();
    expect(game.getNavigation().waypoint).toBeUndefined();
    unsubscribe();
  });

  it.each([{}, { isWindow: true }, { isDoor: true }])('keeps a nearby pin behind cover until it is reachable (%o)', flags => {
    game.walls = [{ p1: new Vector2(115, 80), p2: new Vector2(115, 120), ...flags }];
    game.setWaypoint(new Vector2(125, 100));
    game.update(1 / 60);
    expect(game.waypoint).toEqual(new Vector2(125, 100));
    game.walls = [];
    game.update(1 / 60);
    expect(game.waypoint).toBeNull();
  });

  it('recognizes a pin on a cabinet but keeps one hidden behind it', () => {
    game.largeCabinets = [new LargeCabinet(112, 80, 20, 40)];
    game.setWaypoint(new Vector2(134, 100));
    game.update(1 / 60);
    expect(game.waypoint).toEqual(new Vector2(134, 100));
    game.setWaypoint(new Vector2(122, 100));
    game.update(1 / 60);
    expect(game.waypoint).toBeNull();
  });

  it('allows clearing a far pin and arriving at a point on a wall', () => {
    game.setWaypoint(game.extractionZone.center);
    game.setWaypoint(null);
    expect(game.getNavigation().waypoint).toBeUndefined();
    game.walls = [{ p1: new Vector2(120, 80), p2: new Vector2(120, 120) }];
    game.setWaypoint(new Vector2(120, 100));
    game.update(1 / 60);
    expect(game.waypoint).toBeNull();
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
    expect(game.interactions.target).toMatchObject({ kind: 'cash', label: `Take $${cash.getValue()}` });
    expect(game.tryInteract()).toBe(true);
    expect(game.player.pickupAnim?.itemWorldPos).toEqual(cash.pos);
    expect(game.interactions.target).toBeNull();
    expect(game.tryInteract()).toBe(false);
    finishPickup();
    expect(game.player.money).toBe(cash.getValue());
    expect(game.interactions.target?.label).toBe('Take 34 pistol rounds');
    expect(game.tryInteract()).toBe(true);
    finishPickup();
    expect(game.player.getWeaponAmmo('pistol').reserve).toBe(85);
    expect(game.interactions.target?.kind).toBe('full');
    expect(game.tryInteract()).toBe(false);
  });

  it('follows the original stack as its cabinet moves until contact, then carries it away', () => {
    const shelf = new SmallCabinet(115, 90, 20, 20);
    const cash = new Cash(shelf.pos.clone());
    cash.setParentCabinet(shelf);
    game.smallCabinets = [shelf];
    game.cashes = [cash];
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

  it('leaves ammo behind when the player steps away and cannot claim it by walking back', () => {
    game.gunDrops = [new GunDrop(new Vector2(134, 100), weaponRegistry.get('pistol'))];
    expect(game.tryInteract()).toBe(true);
    game.inputManager.input.a = true;
    tick();
    game.inputManager.input.a = false;
    game.player.pos.x = 100;
    finishPickup();
    expect(game.gunDrops).toHaveLength(1);
    expect(game.player.getWeaponAmmo('pistol').reserve).toBe(51);
  });

  it('does not consume a kit through a door that closes while reaching', () => {
    game.player.takeDamage(40);
    game.medkits = [new Medkit(new Vector2(132, 100))];
    expect(game.tryInteract()).toBe(true);
    tick();
    game.walls = [{ isDoor: true, p1: new Vector2(115, 80), p2: new Vector2(115, 120) }];
    tick();
    game.walls = [];
    finishPickup();
    expect(game.player.health).toBe(60);
    expect(game.medkits[0].isBeingPickedUp).toBe(false);
    expect(game.interactions.target?.kind).toBe('heal');
  });

  it('releases held loot without credit when killed before stowing it', () => {
    const cash = new Cash(new Vector2(132, 100));
    game.cashes = [cash];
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

  it('previews and reports only the health actually restored', () => {
    game.player.takeDamage(8);
    game.medkits = [new Medkit(new Vector2(114, 100))];
    tick();
    expect(game.interactions.target?.label).toBe('Heal +8 HP');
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

  it.each([true, false])('keeps loot and its pin behind a bullet hole until a hand fits (glass %s)', isWindow => {
    const item = new Cash(new Vector2(125, 100));
    game.cashes = [item];
    game.setWaypoint(item.pos);
    const gap = (halfWidth: number) => [
      { p1: new Vector2(115, 80), p2: new Vector2(115, 100 - halfWidth), isWindow },
      { p1: new Vector2(115, 120), p2: new Vector2(115, 100 + halfWidth), isWindow },
    ];
    game.walls = gap(1);
    tick();
    expect(game.interactions).toEqual({ nearby: [], target: null });
    expect(game.tryInteract()).toBe(false);
    expect(game.waypoint).toEqual(item.pos);
    game.walls = gap(4);
    tick();
    expect(game.waypoint).toBeNull();
    expect(game.interactions.target).toMatchObject({ kind: 'cash', item });
    expect(game.tryInteract()).toBe(true);
  });

  it('uses the visible handle even when another door is closer behind the player', () => {
    game.walls = [
      { id: 'rear', isDoor: true, p1: new Vector2(88, 64), p2: new Vector2(88, 104) },
      { id: 'front', isDoor: true, p1: new Vector2(132, 64), p2: new Vector2(132, 104) },
    ];
    tick();
    expect(game.interactions.target).toMatchObject({ label: 'Open door', doorId: 'front' });
    expect(game.tryInteract()).toBe(true);
    expect(game.player.doorAnim?.doorId).toBe('front');
  });

  it('shows the extraction amount even when facing away from the exit', () => {
    game.player.money = 500;
    game.totalCash = 1000;
    game.player.pos = game.extractionZone.center.add(new Vector2(12, 0));
    tick();
    expect(game.interactions.target?.label).toBe('Extract for $625');
    expect(game.tryInteract()).toBe(true);
    expect(game.bankedCash).toBe(625);
  });
});

describe('Quiet restraints', () => {
  let guard: Enemy;
  const tick = (frames = 1) => {
    for (let i = 0; i < frames; i++) game.update(1 / 60);
  };
  const press = (key: string, type = 'keydown') => window.dispatchEvent(Object.assign(new Event(type), { key }));

  beforeEach(async () => {
    game.start();
    await game.weaponsReady;
    guard = new Enemy(128, 100, undefined, 'pistol', () => 0);
    game.enemies = [guard];
    tick();
  });

  it('requires a continuous hold and leaves a usable gun without a kill or a sighting', () => {
    expect(game.interactions.target).toMatchObject({ kind: 'subdue', progress: 0, guard });
    press('e');
    tick(18);
    expect(game.interactions.target).toMatchObject({ kind: 'subdue', progress: 0.5 });
    expect(game.tryInteract()).toBe(false);
    press('e', 'keyup');
    tick(20);
    expect(game.interactions.target).toMatchObject({ kind: 'subdue', progress: 0 });
    press('e');
    tick(35);
    expect(game.restrainedGuards).toHaveLength(0);
    tick();
    expect(game.getRunStats()).toMatchObject({
      enemiesTotal: 1, enemiesKilled: 0, enemiesSubdued: 1, timesSpotted: 0, shotsFired: 0,
    });
    expect(game.enemies).toHaveLength(0);
    expect(game.bloodSplatters).toHaveLength(0);
    expect(guard.health).toBe(50);
    expect(game.interactions.target).toMatchObject({ kind: 'ammo', label: 'Take 34 pistol rounds' });
    tick(70);
    expect(game.gunDrops).toHaveLength(1);
    press('e', 'keyup');
    press('e');
    tick(50);
    expect(game.gunDrops).toHaveLength(0);
    expect(game.player.getWeaponAmmo('pistol').reserve).toBe(85);
  });

  it.each(['pause', 'wound', 'reload', 'weapon', 'shot', 'decoy', 'distance', 'turn', 'lostTarget'])(
    'discards progress on %s and cannot transfer it to a second guard', reason => {
      press('e');
      tick(24);
      if (reason === 'pause') game.pause();
      if (reason === 'wound') game.player.takeDamage(1);
      if (reason === 'reload') press('r');
      if (reason === 'weapon') press('2');
      if (reason === 'shot') game.tryShoot(1);
      if (reason === 'decoy') press('q');
      if (reason === 'distance') guard.pos.x = 152;
      if (reason === 'turn') {
        guard.dir = new Vector2(-1, 0);
        guard.playerAngle = Math.PI;
      }
      if (reason === 'lostTarget') game.enemies = [new Enemy(127, 100, undefined, 'pistol', () => 0)];
      tick(24);
      expect(game.restrainedGuards).toHaveLength(0);
    }
  );

  it('never offers a restraint from the front, behind the player, during combat or beyond reach', () => {
    for (const other of [
      new Enemy(128, 100, undefined, 'pistol', () => 0.5),
      new Enemy(72, 100, undefined, 'pistol', () => 0.5),
      new Enemy(135, 100, undefined, 'pistol', () => 0),
    ]) {
      game.enemies = [other];
      expect(game.tryInteract()).toBe(false);
    }
    game.enemies = [guard];
    guard.awarenessState = 'engaged';
    expect(game.tryInteract()).toBe(false);
    guard.awarenessState = 'idle';
    game.player.isReloading = true;
    expect(game.tryInteract()).toBe(false);
  });

  it('lets a player sneak after a moving patrol while holding the action', () => {
    const walking = new Enemy(131, 100, undefined, 'assault_rifle', () => 1);
    game.enemies = [walking];
    game.inputManager.input.rightClick = true;
    game.inputManager.input.d = true;
    press('e');
    tick(36);
    expect(game.restrainedGuards).toHaveLength(1);
    expect(game.restrainedGuards[0].pos.x).toBeGreaterThan(140);
    expect(game.gunDrops[0].ammoAmount).toBe(60);
    expect(game.player.pos.x).toBeGreaterThan(120);
    expect(walking.suspicionMeter).toBe(0);
  });

  it('cancels if a door swings between the player and guard during a hold', () => {
    press('e');
    tick(24);
    game.walls = [{ p1: new Vector2(114, 80), p2: new Vector2(114, 120), isDoor: true, hasHandle: false }];
    tick();
    game.walls = [];
    tick(24);
    expect(game.restrainedGuards).toHaveLength(0);
    expect(game.interactions.target).toMatchObject({ kind: 'subdue', progress: 0 });
  });

  it('blocks a reaching hand at glass, bullet holes and either height of cabinet', () => {
    const wall = (a: number, b: number) => ({ p1: new Vector2(114, a), p2: new Vector2(114, b) });
    game.walls = [{ ...wall(80, 120), isWindow: true }];
    expect(game.tryInteract()).toBe(false);
    game.walls = [wall(80, 99), wall(101, 120)];
    expect(game.tryInteract()).toBe(false);
    game.walls = [];
    game.smallCabinets = [new SmallCabinet(111, 90, 6, 20)];
    expect(game.tryInteract()).toBe(false);
    game.smallCabinets = [];
    game.largeCabinets = [new LargeCabinet(111, 90, 6, 20)];
    expect(game.tryInteract()).toBe(false);
  });

  it('lets the player extract without accidentally grabbing a nearby guard', () => {
    game.player.pos = game.extractionZone.center.clone();
    guard.pos = game.player.pos.add(new Vector2(23, 0));
    expect(game.tryInteract()).toBe(true);
    expect(game.runStatus).toBe('extracted');
    expect(game.restrainedGuards).toHaveLength(0);
  });
});

describe('Extraction bonuses', () => {
  it.each([
    { cash: 0, spotted: 0, payout: 0 },
    { cash: 200, spotted: 0, payout: 250 },
    { cash: 200, spotted: 3, payout: 200 },
    { cash: 600, spotted: 1, payout: 750 },
    { cash: 600, spotted: 0, payout: 900 },
  ])('deposits $payout once for $cash cash and $spotted sightings', ({ cash, spotted, payout }) => {
    game.player.money = cash;
    game.totalCash = 600;
    game.bankedCash = 1200;
    game.timesSpotted = spotted;
    game.player.pos = game.extractionZone.center.clone();
    game.update(1 / 60);
    expect(game.interactions.target?.label).toBe(`Extract for $${payout}`);
    expect(game.tryInteract()).toBe(true);
    expect(game.tryInteract()).toBe(false);
    expect(game.getRunStats()).toMatchObject({ bankedCash: 1200 + payout, cashCollected: cash });
  });

  it('keeps prior deposits but forfeits loot and both potential bonuses on death', () => {
    game.bankedCash = 1200;
    game.totalCash = game.player.money = 600;
    game.player.takeDamage(100);
    for (let i = 0; i < 45; i++) game.update(1 / 60);
    expect(game.runStatus).toBe('dead');
    expect(game.getRunStats()).toMatchObject({ bankedCash: 1200, cashCollected: 600 });
  });
});

describe('Decoy equipment', () => {
  beforeEach(async () => {
    game.start();
    await game.weaponsReady;
  });

  const q = (type: 'keydown' | 'keyup') => window.dispatchEvent(Object.assign(new Event(type), { key: 'q' }));
  function toss() {
    q('keydown');
    q('keyup');
  }

  it('limits throws per floor without spending ammo, cash, or shots', () => {
    const change = vi.fn();
    const unbind = eventBus.on('decoy:changed', change);
    game.walls = [{ p1: new Vector2(175, 20), p2: new Vector2(175, 120), isWindow: true }];
    toss();
    expect(game.decoys[0].destination).toEqual(new Vector2(172, 100));
    expect(game.decoysLeft).toBe(1);
    toss();
    toss();
    expect(game.decoys).toHaveLength(2);
    expect(game.decoysLeft).toBe(0);
    expect(change).toHaveBeenLastCalledWith({ remaining: 0, aiming: false });
    unbind();
    expect(game.player.ammo).toBe(30);
    expect(game.shotsFired).toBe(0);
    expect(game.player.money).toBe(0);
  });

  it('cancels on right click, pause, and reload, and ignores a late key release', async () => {
    Object.assign(game.canvas, {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    });
    q('keydown');
    expect(game.aimingDecoy).toBe(true);
    game.canvas.dispatchEvent(Object.assign(new Event('mousedown'), { clientX: 500, clientY: 300, button: 2 }));
    q('keyup');
    expect(game.aimingDecoy).toBe(false);
    q('keydown');
    game.pause();
    game.start();
    await game.weaponsReady;
    q('keyup');
    game.player.ammo--;
    q('keydown');
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'r' }));
    q('keyup');
    toss();
    expect(game.decoysLeft).toBe(2);
    expect(game.decoys).toHaveLength(0);
  });

  it('pulses three times even without an audio device, then releases the spent decoy', () => {
    const chirps: Vector2[] = [];
    const unbind = eventBus.on('sound:played', ({ type, pos }) => {
      if (type === 'decoy') chirps.push(pos);
    });
    toss();
    const target = game.decoys[0].destination;
    for (let i = 0; i < 360; i++) game.update(1 / 60);
    unbind();
    expect(chirps).toEqual([target, target, target]);
    expect(game.decoys).toHaveLength(0);
  });

  it('lets guards hear a decoy through a single wall at its tile joint', () => {
    const guard = new Enemy(280, 100, undefined, 'assault_rifle', () => 0);
    game.enemies = [guard];
    game.walls = [
      { p1: new Vector2(260, 60), p2: new Vector2(260, 100) },
      { p1: new Vector2(260, 100), p2: new Vector2(260, 140) },
    ];
    toss();
    const decoy = game.decoys[0];
    const lure = vi.spyOn(guard, 'alertTo');
    // The guard is still behind the joint when the decoy lands.
    vi.spyOn(guard, 'update').mockImplementation(() => {});
    for (let i = 0; i < 30; i++) game.update(1 / 60);
    expect(lure).toHaveBeenCalledWith(decoy.pos, 0.3, 4);
  });

  it('only redirects guards that can hear a landing and have no confirmed target', () => {
    const guard = (x: number, y: number) => new Enemy(x, y, undefined, 'assault_rifle', () => 0);
    const nearby = guard(260, 100);
    const behindWall = guard(350, 100);
    const distant = guard(550, 100);
    const busy = guard(260, 150);
    busy.awarenessState = 'engaged';
    busy.investigateTarget = new Vector2(280, 150);
    game.enemies = [nearby, behindWall, distant, busy];
    game.walls = [{ p1: new Vector2(300, 20), p2: new Vector2(300, 240) }];
    toss();
    const decoy = game.decoys[0];
    game.update(1 / 60);
    expect(nearby.awarenessState).toBe('idle');
    for (let i = 0; i < 22; i++) game.update(1 / 60);
    expect(nearby.investigateTarget).toEqual(decoy.pos);
    expect(nearby.awarenessState).toBe('investigating');
    expect(behindWall.awarenessState).toBe('idle');
    expect(distant.awarenessState).toBe('idle');
    expect(busy.investigateTarget).toEqual(new Vector2(280, 150));
    expect(game.timesSpotted).toBe(0);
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

describe('Sight warnings', () => {
  const cover = { p1: new Vector2(155, 10), p2: new Vector2(155, 210) };
  const guard = (y: number) => new Enemy(220, y, undefined, 'assault_rifle', () => 0.5);

  it('shows the strongest current observer and clears as soon as solid cover intervenes', () => {
    const a = guard(80);
    const b = guard(140);
    game.enemies = [a, b];
    a.suspicionMeter = 0.25;
    b.suspicionMeter = 0.8;
    const changes: number[] = [];
    const off = eventBus.on('game:exposureChanged', value => changes.push(value));
    try {
      game.walls = [{ ...cover, isWindow: true }];
      game.update(1 / 60);
      expect(changes).toEqual([80]);
      b.isDead = true;
      game.update(1 / 60);
      expect(changes).toEqual([80, 26]);
      game.walls = [cover];
      for (let i = 0; i < 6; i++) game.update(1 / 60);
      expect(changes).toEqual([80, 26, 0]);
      expect(a.suspicionMeter).toBeGreaterThan(0);
    } finally {
      off();
    }
  });

  it('distinguishes noise, confirmation and pursuing a last known position', () => {
    const observer = guard(100);
    game.enemies = [observer];
    game.walls = [cover];
    observer.alertToGunshot(game.player.pos, 1);
    const changes: number[] = [];
    const off = eventBus.on('game:exposureChanged', value => changes.push(value));
    try {
      game.update(1 / 60);
      expect(observer.suspicionMeter).toBe(1);
      expect(changes).toEqual([]);
      game.walls = [];
      game.update(1 / 60);
      expect(changes).toEqual([100]);
      game.walls = [cover];
      game.update(1 / 60);
      expect(observer.awarenessState).toBe('engaged');
      expect(changes).toEqual([100, 0]);
      game.walls = [];
      game.update(1 / 60);
      expect(changes).toEqual([100, 0, 100]);
    } finally {
      off();
    }
  });
});

describe('Stealth scoring', () => {
  it('reports the first confirmed sighting on extraction, with no points for noise alone', async () => {
    game.stop();
    game = new Game(game.canvas, { seed: 0 });
    await game.weaponsReady;
    const guard = game.enemies[0];
    game.enemies = [guard];
    game.smallCabinets = [];
    game.largeCabinets = [];
    game.player = new Player(180, 200, Math.PI);
    game.snapCameraToPlayer();
    guard.pos = new Vector2(300, 200);
    guard.dir = new Vector2(-1, 0);
    guard.playerAngle = guard.gunAngle = Math.PI;
    game.walls = [{ p1: new Vector2(240, 100), p2: new Vector2(240, 300) }];
    vi.spyOn(game.map, 'getSegments').mockImplementation(() => game.walls);

    for (let i = 0; i < 4; i++) {
      game.tryShoot(i * 0.1);
      for (let j = 0; j < 6; j++) game.update(1 / 60);
    }
    expect(game.shotsFired).toBe(4);
    expect(guard.suspicionMeter).toBe(1);
    expect(game.getRunStats().timesSpotted).toBe(0);
    expect(game.player.health).toBe(100);

    game.walls = [];
    for (let i = 0; i < 8; i++) game.update(1 / 60);
    expect(game.getRunStats().timesSpotted).toBe(1);
    const onEnd = vi.fn();
    const unbind = eventBus.on('game:runEnded', onEnd);
    game.player.pos = game.extractionZone.center.clone();
    expect(game.tryInteract()).toBe(true);
    unbind();
    expect(onEnd).toHaveBeenCalledWith({
      outcome: 'extracted', stats: expect.objectContaining({ timesSpotted: 1 }),
    });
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

  it('updates the scene between shots as a door dents and breaks away', () => {
    game.map = new Facility(32, 32, floorRandom(0, 1));
    game.walls = game.map.getSegments();
    const door = game.walls.find(s => s.isDoor && s.p1.x === s.p2.x)!;
    const { x, y } = door.p1.add(door.p2).mul(0.5);
    game.player = new Player(x - 25, y);
    game.player.adsProgress = 1;
    const guard = new Enemy(x + 18, y);
    game.enemies = [guard];
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    game.tryShoot(1);
    expect(game.walls).toBe(game.map.getSegments());
    expect(game.bullets[0].targetPos.x).toBeCloseTo(x);
    game.tryShoot(1.2);
    expect(game.bullets[1].targetPos.x).toBeCloseTo(x + 1);
    expect(game.map.getDoorHandleWorldPos(door.doorId!)).toBeNull();
    expect(guard.health).toBe(50);
    game.tryShoot(1.4);
    expect(guard.health).toBe(40);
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
