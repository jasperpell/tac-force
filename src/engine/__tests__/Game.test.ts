import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Enemy } from '../../entities/Enemy';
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
  game.player.pos = new Vector2(100, 100);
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
