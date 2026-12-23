import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Enemy } from '../../entities/Enemy';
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
beforeEach(async () => {
  game = new Game({ width: 800, height: 600 } as HTMLCanvasElement);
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
