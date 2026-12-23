import { Player } from '../entities/Player';
import { Enemy } from '../entities/Enemy';
import { Bullet } from '../entities/Bullet';
import { Debris } from '../entities/Debris';
import { Casing } from '../entities/Casing';
import { Vector2 } from './Vector2';
import { Raycaster } from './Raycaster';
import { canFire, traceShot } from './Shot';
import type { LineSegment } from './Raycaster';
import rifleMagazineUrl from '../assets/assault_rifle_magazine.svg';
import rifleLoadedMagazineUrl from '../assets/assault_rifle_magazine_loaded.svg';
import casingSvgUrl from '../assets/casing.svg';
import { MagazineDrop } from '../entities/MagazineDrop';
import { GunDrop } from '../entities/GunDrop';
import { BloodSplatter } from '../entities/BloodSplatter';
import { SmallCabinet } from '../entities/SmallCabinet';
import { LargeCabinet } from '../entities/LargeCabinet';
import { Cash } from '../entities/Cash';
import { Medkit } from '../entities/Medkit';
import { DECOYS_PER_FLOOR, DECOY_RADIUS, landingPoint, NoiseDecoy } from '../entities/NoiseDecoy';
import type { GameSettings } from './Settings';
import { soundSystem } from './SoundSystem';
import type { DetachedChunk } from './Map';
import { Map, getDoorApproachPos } from './Map';
import { findInteractions, restraintPrompt } from './Interactions';
import { canSubdue, Restraint } from './Restraint';
import type { RestrainedGuard } from './Restraint';
import type { Interactions } from './Interactions';
import type { Room } from './MapGenerator';
import { eventBus } from './EventBus';
import type { Navigation, RunStats } from './EventBus';
import { bearingTo, reachedWaypoint } from './Navigation';
import { InputManager } from './InputManager';
import { GameLoop } from './GameLoop';
import { floorRandom, newRunSeed } from './RunCode';
import { RenderSystem } from './RenderSystem';
import type { ExtractionZone, FloatingText } from './RenderSystem';
import { SoundIndicator } from './SoundIndicator';
import { extractionPayout } from './Payout';
import { Pathfinder } from './Pathfinder';
import { overlaps, segmentBounds } from './Placement';
import { weaponRegistry } from '../assets/3d-models/WeaponRegistry';
import type { WeaponId } from '../assets/3d-models/types';
import { getWeaponGrip, gunPivotWorld } from '../assets/3d-models/gripPose';

export type RunStatus = 'playing' | 'dead' | 'extracted';

export interface GameOptions {
  seed?: number;
  floor?: number;
  bankedCash?: number;
}

export class Game {
  player: Player;
  enemies: Enemy[] = [];
  restrainedGuards: RestrainedGuard[] = [];
  private restraint: Restraint | null = null;
  bullets: Bullet[] = [];
  debrisList: Debris[] = [];
  casings: Casing[] = [];
  magazines: MagazineDrop[] = [];
  gunDrops: GunDrop[] = [];
  bloodSplatters: BloodSplatter[] = [];
  smallCabinets: SmallCabinet[] = [];
  largeCabinets: LargeCabinet[] = [];
  cashes: Cash[] = [];
  medkits: Medkit[] = [];
  decoys: NoiseDecoy[] = [];
  decoysLeft = DECOYS_PER_FLOOR;
  aimingDecoy = false;
  floatingTexts: FloatingText[] = [];
  pendingPickupCash: Cash | null = null;
  pendingPickupGun: GunDrop | null = null;
  pendingPickupMedkit: Medkit | null = null;
  walls: LineSegment[] = [];
  map: Map;
  extractionZone: ExtractionZone;
  interactions: Interactions = { target: null, nearby: [] };
  extractionRoomRect?: { x: number; y: number; w: number; h: number };

  canvas: HTMLCanvasElement;
  inputManager: InputManager;
  gameLoop: GameLoop;
  renderSystem: RenderSystem;

  rifleMagazineImage: HTMLImageElement;
  rifleLoadedMagazineImage: HTMLImageElement;
  casingImage: HTMLImageElement;

  weaponsReady: Promise<void>;

  cameraPos: Vector2 = new Vector2(0, 0);
  cameraZoom: number = 3;
  currentBaseAccuracy: number = Math.PI / 48;

  muzzleFlashTimer: number = 0;
  visualRecoil: number = 0;
  cameraShake: number = 0;
  private shakeEnabled = true;
  private reducedFlashes = false;
  private dynamicReticle = true;
  hitmarkerTimer: number = 0;
  hitmarkerDuration: number = 0.16;
  hitmarkerIsKill: boolean = false;
  damageFlashTimer: number = 0;
  damageIndicators: Array<{ sourcePos: Vector2; timer: number; duration: number }> = [];
  devMode: boolean = false;
  soundIndicator: SoundIndicator = new SoundIndicator();

  readonly seed: number;
  floor: number = 1;
  bankedCash: number = 0;
  runStatus: RunStatus = 'playing';
  totalCash: number = 0;
  shotsFired: number = 0;
  shotsHit: number = 0;
  timesSpotted: number = 0;

  private unbindListeners: Array<() => void> = [];
  private startGeneration = 0;
  private deployed = false;
  private simulationTime = 0;
  private exposure = 0;
  private navigation: Navigation | null = null;
  waypoint: Vector2 | null = null;
  private deathDelayTimer = 0;

  constructor(canvas: HTMLCanvasElement, options: GameOptions = {}) {
    this.canvas = canvas;
    this.floor = options.floor ?? 1;
    this.bankedCash = options.bankedCash ?? 0;

    this.seed = options.seed ?? newRunSeed();
    this.map = new Map(32, 32, floorRandom(this.seed, this.floor));
    this.player = new Player(
      this.map.spawnRoom.centerX * this.map.tileSize,
      this.map.spawnRoom.centerY * this.map.tileSize,
      // Spawn edges are ordered top, right, bottom, left. Look into the building.
      [Math.PI / 2, Math.PI, -Math.PI / 2, 0][this.map.spawnEdge]
    );
    this.snapCameraToPlayer();

    this.inputManager = new InputManager();
    this.renderSystem = new RenderSystem(canvas);

    this.gameLoop = new GameLoop(
      (dt) => this.update(dt),
      (alpha) => this.render(alpha)
    );

    this.rifleMagazineImage = new Image();
    this.rifleMagazineImage.src = rifleMagazineUrl;
    this.rifleLoadedMagazineImage = new Image();
    this.rifleLoadedMagazineImage.src = rifleLoadedMagazineUrl;
    this.casingImage = new Image();
    this.casingImage.src = casingSvgUrl;
    this.weaponsReady = weaponRegistry.whenReady();

    this.walls = this.map.getSegments();
    this.smallCabinets = this.map.smallCabinetsData.map(c => new SmallCabinet(c.x, c.y, c.w, c.h, c.wallSide));
    this.largeCabinets = this.map.largeCabinetsData.map(c => new LargeCabinet(c.x, c.y, c.w, c.h, c.wallSide));
    this.extractionZone = this.createExtractionZone();

    const lootRandom = floorRandom(this.seed, this.floor, 1);
    // Each low cabinet has a 50% chance to have cash on top of it.
    // Low Cabinet 1 (0.5x0.5 tiles) gets 1 cash, Low Cabinet 2 (1x0.5 tiles) can get 1 or 2.
    const cabinetCashMargin = 5; // keep cash inset from the cabinet's edges
    for (const cab of this.smallCabinets) {
      if (lootRandom() >= 0.5) continue;

      const is2x1 = Math.max(cab.w, cab.h) > 30;
      const cashCount = is2x1 ? (lootRandom() < 0.5 ? 1 : 2) : 1;
      const halfW = Math.max(cab.w / 2 - cabinetCashMargin, 0);
      const halfH = Math.max(cab.h / 2 - cabinetCashMargin, 0);

      for (let i = 0; i < cashCount; i++) {
        // Two stacks share a long cabinet. Keep each on its own half with a gap.
        const side = i === 0 ? -1 : 1;
        const x = cashCount === 2 && cab.w > cab.h ? side * (0.5 + lootRandom() * 0.5) : lootRandom() * 2 - 1;
        const y = cashCount === 2 && cab.h > cab.w ? side * (0.5 + lootRandom() * 0.5) : lootRandom() * 2 - 1;
        const cashX = cab.pos.x + x * halfW;
        const cashY = cab.pos.y + y * halfH;
        const cash = new Cash(new Vector2(cashX, cashY), lootRandom);
        cash.setParentCabinet(cab);
        this.cashes.push(cash);
      }
    }
    // A floor should still offer loot if every cabinet rolled empty.
    if (this.cashes.length === 0) {
      const cabinet = this.smallCabinets[Math.floor(lootRandom() * this.smallCabinets.length)];
      const cash = new Cash((cabinet?.pos ?? this.extractionZone.center).clone(), lootRandom);
      if (cabinet) cash.setParentCabinet(cabinet);
      this.cashes.push(cash);
    }
    this.totalCash = this.cashes.reduce((sum, cash) => sum + cash.getValue(), 0);

    // Spawn 2-3 medkits across non-spawn rooms (preferring empty low cabinets when available)
    const medkitTarget = 2 + Math.floor(lootRandom() * 2);
    const allCabinets = [...this.smallCabinets, ...this.largeCabinets];
    const spawnRooms = this.map.rooms.filter(
      (room) => room !== this.map.spawnRoom
    );
    const ts = this.map.tileSize;
    const emptySmallCabinets = this.smallCabinets.filter(
      cab => !this.cashes.some(cash => cash.parentCabinet === cab)
    );
    for (let i = 0; i < medkitTarget; i++) {
      const cab = emptySmallCabinets.pop();
      if (cab) {
        const medkit = new Medkit(cab.pos.clone(), lootRandom);
        medkit.setParentCabinet(cab);
        this.medkits.push(medkit);
        continue;
      }
      if (spawnRooms.length === 0) break;
      for (let attempt = 0; attempt < 40; attempt++) {
        const room = spawnRooms[Math.floor(lootRandom() * spawnRooms.length)];
        const mx = (room.x + 0.5 + lootRandom() * Math.max(0.1, room.w - 1)) * ts;
        const my = (room.y + 0.5 + lootRandom() * Math.max(0.1, room.h - 1)) * ts;
        if (this.map.isPlayablePosition(mx, my, 10, allCabinets)) {
          this.medkits.push(new Medkit(new Vector2(mx, my), lootRandom));
          break;
        }
      }
    }

    // Spawn enemies at random positions inside facility rooms, avoiding the spawn room,
    // cabinets, and any void outside the unbreakable outer walls.
    const guardRandom = floorRandom(this.seed, this.floor, 2);
    const makeGuard = (x: number, y: number, weapon: WeaponId, index: number) =>
      new Enemy(x, y, () => {
        this.timesSpotted++;
        this.emitStats();
      }, weapon, floorRandom(this.seed, this.floor, 3 + index));
    const enemyCount = Math.min(20, 12 + (this.floor - 1) * 2);
    const enemyRadius = 10;
    const spawnMargin = enemyRadius + 4;

    for (let i = 0; i < enemyCount; i++) {
      let ex = 0;
      let ey = 0;
      let placed = false;

      for (let attempts = 0; attempts < 100; attempts++) {
        const room = spawnRooms[Math.floor(guardRandom() * spawnRooms.length)];
        const roomMinX = room.x * ts + spawnMargin;
        const roomMaxX = (room.x + room.w) * ts - spawnMargin;
        const roomMinY = room.y * ts + spawnMargin;
        const roomMaxY = (room.y + room.h) * ts - spawnMargin;

        if (roomMaxX <= roomMinX || roomMaxY <= roomMinY) continue;

        ex = roomMinX + guardRandom() * (roomMaxX - roomMinX);
        ey = roomMinY + guardRandom() * (roomMaxY - roomMinY);

        if (this.map.isPlayablePosition(ex, ey, enemyRadius, allCabinets)) {
          const overlapsEnemy = this.enemies.some(e => e.pos.distSq(new Vector2(ex, ey)) < (enemyRadius * 2.2) ** 2);
          if (!overlapsEnemy) {
            placed = true;
            break;
          }
        }
      }

      if (placed) {
        const weapon = guardRandom() < 0.35 ? 'pistol' : 'assault_rifle';
        this.enemies.push(makeGuard(ex, ey, weapon, this.enemies.length));
      }
    }

    if (this.enemies.length >= 3 && !this.enemies.some(e => e.equippedWeaponId === 'pistol')) {
      const idx = Math.floor(guardRandom() * this.enemies.length);
      const { pos } = this.enemies[idx];
      this.enemies[idx] = makeGuard(pos.x, pos.y, 'pistol', idx);
    }

    this.setupEvents();
    this.emitStats();
    this.updateNavigation();
  }

  private createExtractionZone(): ExtractionZone {
    const sr = this.map.spawnRoom;
    const pb = this.map.playBounds;
    const ts = this.map.tileSize;
    const targetDepth = 28;
    const targetSpan = 56;
    const pad = 6;
    const oppositeEdge = (this.map.spawnEdge + 2) % 4;
    const allCabinets = [...this.smallCabinets, ...this.largeCabinets];

    const nonSpawnRooms = this.map.rooms.filter((room) => room !== sr);
    const fitsPad = (room: Room) =>
      room.w * ts >= targetDepth + pad * 2 && room.h * ts >= targetDepth + pad * 2;
    const eligible = nonSpawnRooms.filter(fitsPad);
    const pool = eligible.length > 0 ? eligible : nonSpawnRooms.length > 0 ? nonSpawnRooms : [sr];

    const touchesEdge = (room: Room, edge: number): boolean => {
      if (edge === 0) return room.y === pb.y;
      if (edge === 1) return room.x + room.w === pb.x + pb.w;
      if (edge === 2) return room.y + room.h === pb.y + pb.h;
      return room.x === pb.x;
    };

    const outerRooms = pool.filter((room) => [0, 1, 2, 3].some((edge) => touchesEdge(room, edge)));
    const ranked = (outerRooms.length > 0 ? outerRooms : pool)
      .slice()
      .sort((a, b) => {
        const da = (a.centerX - sr.centerX) ** 2 + (a.centerY - sr.centerY) ** 2;
        const db = (b.centerX - sr.centerX) ** 2 + (b.centerY - sr.centerY) ** 2;
        return db - da;
      });

    const blockers = [
      ...this.walls.map(segmentBounds),
      ...allCabinets.map(cab => ({
        x: cab.pos.x - cab.w / 2, y: cab.pos.y - cab.h / 2, w: cab.w, h: cab.h,
      })),
    ];

    const makeZone = (x: number, y: number, w: number, h: number): ExtractionZone => ({
      x,
      y,
      w,
      h,
      center: new Vector2(x + w / 2, y + h / 2),
    });

    const getCandidates = (room: Room): ExtractionZone[] => {
      const left = room.x * ts;
      const top = room.y * ts;
      const roomW = room.w * ts;
      const roomH = room.h * ts;
      const hDepth = Math.min(targetDepth, Math.max(16, roomH - pad * 2));
      const hSpan = Math.min(targetSpan, Math.max(20, roomW - pad * 2));
      const vDepth = Math.min(targetDepth, Math.max(16, roomW - pad * 2));
      const vSpan = Math.min(targetSpan, Math.max(20, roomH - pad * 2));

      const edgeOrder = [oppositeEdge, 0, 1, 2, 3].filter(
        (edge, idx, arr) => arr.indexOf(edge) === idx && touchesEdge(room, edge)
      );
      const candidates: ExtractionZone[] = [];
      for (const edge of edgeOrder) {
        if (edge === 0) {
          candidates.push(makeZone(left + (roomW - hSpan) / 2, top + pad, hSpan, hDepth));
        } else if (edge === 1) {
          candidates.push(makeZone(left + roomW - vDepth - pad, top + (roomH - vSpan) / 2, vDepth, vSpan));
        } else if (edge === 2) {
          candidates.push(makeZone(left + (roomW - hSpan) / 2, top + roomH - hDepth - pad, hSpan, hDepth));
        } else {
          candidates.push(makeZone(left + pad, top + (roomH - vSpan) / 2, vDepth, vSpan));
        }
      }
      candidates.push(makeZone(left + (roomW - hSpan) / 2, top + (roomH - hDepth) / 2, hSpan, hDepth));
      return candidates;
    };

    for (const room of ranked) {
      // Each room has a clear center. Cover only extends one tile in from
      // the edges of rooms that measure at least four tiles in both axes.
      const zone = getCandidates(room).find(candidate => !blockers.some(rect => overlaps(candidate, rect, 4)));
      if (zone) {
        this.extractionRoomRect = { x: room.x * ts, y: room.y * ts, w: room.w * ts, h: room.h * ts };
        return zone;
      }
    }

    // Defensive fallback for custom maps with no usable outer rooms.
    this.extractionRoomRect = { x: sr.x * ts, y: sr.y * ts, w: sr.w * ts, h: sr.h * ts };
    return makeZone(sr.centerX * ts - targetSpan / 2, sr.centerY * ts - targetDepth / 2, targetSpan, targetDepth);
  }

  private isPlayerAtExtraction(): boolean {
    const z = this.extractionZone;
    const px = this.player.pos.x;
    const py = this.player.pos.y;
    const margin = 8;
    return px >= z.x - margin && px <= z.x + z.w + margin &&
      py >= z.y - margin && py <= z.y + z.h + margin;
  }

  setWaypoint(point: Vector2 | null) {
    this.waypoint = point?.clone() ?? null;
    this.updateNavigation();
  }

  getNavigation(): Navigation {
    const { pos } = this.player;
    const { spawnRoom, tileSize } = this.map;
    const atExit = this.isPlayerAtExtraction();
    const exit = atExit ? { bearing: 0, tiles: 0 } : bearingTo(pos, this.extractionZone.center, tileSize);
    const waypoint = this.waypoint ? bearingTo(pos, this.waypoint, tileSize) : undefined;
    const inSpawn = pos.x >= spawnRoom.x * tileSize && pos.x < (spawnRoom.x + spawnRoom.w) * tileSize &&
      pos.y >= spawnRoom.y * tileSize && pos.y < (spawnRoom.y + spawnRoom.h) * tileSize;
    return { ...exit, atExit, inSpawn, waypoint };
  }

  private updateNavigation() {
    const next = this.getNavigation();
    const { bearing, tiles, atExit, inSpawn } = next;
    const last = this.navigation;
    if (last && last.bearing === bearing && last.tiles === tiles &&
        last.atExit === atExit && last.inSpawn === inSpawn &&
        last.waypoint?.bearing === next.waypoint?.bearing && last.waypoint?.tiles === next.waypoint?.tiles) return;

    this.navigation = next;
    eventBus.emit('game:navigationChanged', this.navigation);
  }

  applySettings(settings: GameSettings) {
    soundSystem.setVolume(settings.muted ? 0 : settings.volume / 100);
    this.shakeEnabled = settings.cameraShake;
    this.reducedFlashes = settings.reducedFlashes;
    this.dynamicReticle = settings.dynamicReticle;
  }

  resize(width: number, height: number) {
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    const pointer = this.inputManager.screenMousePos;
    if (pointer && (pointer.x >= width || pointer.y >= height)) {
      this.inputManager.screenMousePos = null;
    }
    this.snapCameraToPlayer();
    if (this.inputManager.awaitingAction) this.render(1);
  }

  snapCameraToPlayer() {
    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    // Keep at least nine by six tiles in view where possible.
    const tileSize = this.map.tileSize;
    this.cameraZoom = Math.max(1.5, Math.min(3, this.canvas.width / (tileSize * 9), this.canvas.height / (tileSize * 6)));
    this.cameraPos = new Vector2(this.player.pos.x - cx, this.player.pos.y - cy);
  }

  getRunStats(): RunStats {
    const enemiesKilled = this.enemies.filter(e => e.isDead).length;
    return {
      floor: this.floor,
      cashCollected: this.player.money,
      cashTotal: this.totalCash,
      bankedCash: this.bankedCash,
      enemiesKilled,
      enemiesSubdued: this.restrainedGuards.length,
      enemiesTotal: this.enemies.length + this.restrainedGuards.length,
      runTime: this.simulationTime,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      timesSpotted: this.timesSpotted,
    };
  }

  private emitStats() {
    eventBus.emit('game:statsChanged', this.getRunStats());
  }

  private spawnFloatingText(pos: Vector2, text: string, color: string) {
    this.floatingTexts.push({
      pos: pos.clone(),
      text,
      color,
      timer: 0.9,
      duration: 0.9,
    });
  }

  private finishRun(outcome: 'dead' | 'extracted') {
    if (this.runStatus !== 'playing') return;
    this.runStatus = outcome;
    // Leave the last frame in place and allow the end sound to finish.
    this.stopSimulation();
    if (outcome === 'extracted') {
      this.bankedCash += extractionPayout(this.getRunStats()).total;
      soundSystem.playExtract();
    } else {
      soundSystem.playGameOver();
    }
    const stats = this.getRunStats();
    eventBus.emit('game:statsChanged', stats);
    eventBus.emit('game:runEnded', { outcome, stats });
  }

  private setupEvents() {
    const unbindInteract = eventBus.on('game:interact', () => {
      if (this.runStatus !== 'playing' || this.player.isDead) return;
      this.tryInteract();
    });

    const unbindRelease = eventBus.on('game:releaseInteract', () => {
      this.restraint = null;
    });

    const unbindReload = eventBus.on('weapon:reloadRequested', () => {
      if (this.runStatus !== 'playing' || this.player.isDead) return;
      this.triggerReload();
    });

    const unbindWeaponSwitch = eventBus.on('weapon:switched', ({ activeWeapon }) => {
      if (this.runStatus !== 'playing' || this.player.isDead) return;
      this.restraint = null;
      this.player.switchWeapon(activeWeapon);
    });

    const unbindDevMode = eventBus.on('game:toggleDevMode', () => {
      this.devMode = !this.devMode;
      if (this.inputManager.awaitingAction) this.render(1);
      eventBus.emit('game:devModeToggled', { devMode: this.devMode });
    });

    const unbindDecoy = eventBus.on('decoy:input', command => {
      if (command === 'aim') {
        if (this.canThrowDecoy()) {
          this.restraint = null;
          this.setDecoyAim(true);
        }
        return;
      }
      if (command === 'throw' && this.aimingDecoy && this.canThrowDecoy()) {
        this.decoys.push(new NoiseDecoy(this.player.pos, this.getDecoyTarget()));
        this.decoysLeft--;
      }
      this.setDecoyAim(false);
    });

    const unbindFootstep = eventBus.on('player:footstep', ({ pos }) => {
      this.alertEnemies(pos, 65, 0.08);
    });

    const unbindSound = eventBus.on('sound:played', ({ pos, loudness, type, delay }) => {
      this.soundIndicator.spawn(pos, loudness, type, delay ?? 0);
    });

    const unbindDamaged = eventBus.on('player:damaged', ({ sourcePos }) => {
      this.restraint = null;
      this.damageFlashTimer = 0.28;
      this.cameraShake = Math.max(this.cameraShake, 3.8);
      if (sourcePos) {
        this.damageIndicators.push({
          sourcePos: sourcePos.clone(),
          timer: 0.65,
          duration: 0.65,
        });
      }
      soundSystem.playPlayerHurt();
    });

    const unbindDied = eventBus.on('player:died', () => {
      this.setDecoyAim(false);
      this.deathDelayTimer = 0.65;
      this.cameraShake = Math.max(this.cameraShake, 6);
    });

    this.unbindListeners.push(
      unbindInteract,
      unbindRelease,
      unbindReload,
      unbindWeaponSwitch,
      unbindDevMode,
      unbindDecoy,
      unbindFootstep,
      unbindSound,
      unbindDamaged,
      unbindDied
    );
  }

  private canThrowDecoy() {
    return this.runStatus === 'playing' && !this.player.isDead && this.decoysLeft > 0 &&
      !this.player.isReloading && !this.player.isOpeningDoor() && !this.player.isPickingUpCash() &&
      !this.inputManager.input.isMouseDown;
  }

  private setDecoyAim(aiming: boolean) {
    if (aiming === this.aimingDecoy) return;
    this.aimingDecoy = aiming;
    eventBus.emit('decoy:changed', { remaining: this.decoysLeft, aiming });
  }

  private getDecoyTarget() {
    const pointer = this.inputManager.worldPointer(
      this.cameraPos, this.cameraZoom, this.canvas.width, this.canvas.height
    );
    const target = pointer ?? this.player.pos.add(this.player.dir.mul(this.map.tileSize * 4));
    return landingPoint(this.player.pos, target, this.getEnvironmentSegments());
  }

  private pulseDecoy(pos: Vector2) {
    soundSystem.playDecoy(pos, this.player.pos);
    for (const guard of this.enemies) {
      if (guard.isDead || guard.awarenessState === 'engaged') continue;
      const distance = guard.pos.dist(pos);
      if (distance > DECOY_RADIUS) continue;
      const walls = Pathfinder.countObstructingWalls(pos, guard.pos, this.walls);
      if (walls > 1 || (walls === 1 && distance > DECOY_RADIUS / 2)) continue;
      // Repeated chirps hold attention without building up combat suspicion.
      guard.alertTo(pos, Math.max(0, 0.3 - guard.suspicionMeter), 4);
    }
  }

  private updateInteractions(dt = 0) {
    const handsFree = !this.aimingDecoy && !this.inputManager.input.isMouseDown;
    if (this.restraint) {
      // Lock the hold to its original target. A closer guard or pickup cannot
      // steal progress, and an interrupted hold needs a fresh key press.
      const { guard } = this.restraint;
      const index = this.enemies.indexOf(guard);
      if (handsFree && index >= 0 && canSubdue(this, guard)) {
        if (!this.restraint.advance(dt)) {
          this.interactions = { target: restraintPrompt(guard, this.restraint.progress), nearby: [] };
          return;
        }
        this.enemies.splice(index, 1);
        this.restrainedGuards.push({ pos: guard.pos.clone(), angle: guard.playerAngle });
        this.gunDrops.push(new GunDrop(
          guard.pos.clone(), weaponRegistry.get(guard.equippedWeaponId), guard.playerAngle + Math.PI / 2,
        ));
        this.spawnFloatingText(guard.pos, 'Subdued', '#9bd8ff');
        soundSystem.playRestraint();
        this.emitStats();
      }
      this.restraint = null;
    }

    const exit = this.isPlayerAtExtraction()
      ? { pos: this.extractionZone.center, payout: extractionPayout(this.getRunStats()).total }
      : null;
    this.interactions = findInteractions(this, exit, handsFree);
  }

  tryInteract(): boolean {
    if (this.runStatus !== 'playing' || this.restraint) return false;
    this.updateInteractions();
    const target = this.interactions.target;
    if (!target || target.kind === 'full') return false;

    if (target.kind === 'subdue') {
      this.restraint = new Restraint(target.guard);
      return true;
    }
    if (target.kind === 'extract') {
      this.finishRun('extracted');
    } else if (target.kind === 'door') {
      const approach = getDoorApproachPos(target.segment, this.player.pos);
      if (!this.player.startDoorAnimation(target.doorId, approach, target.pos)) return false;
      this.alertEnemies(target.pos, 95, 0.14);
    } else {
      if (!this.player.startPickupAnimation(target.pos)) return false;
      if (target.kind === 'ammo') this.pendingPickupGun = target.item;
      if (target.kind === 'cash') this.pendingPickupCash = target.item;
      if (target.kind === 'heal') this.pendingPickupMedkit = target.item;
    }
    this.interactions = { target: null, nearby: [] };
    return true;
  }

  start() {
    if (this.runStatus !== 'playing') return;
    soundSystem.resume();
    const generation = ++this.startGeneration;
    void this.weaponsReady.then(() => {
      if (generation !== this.startGeneration) return;
      // Draw a static first view. Starting the clock at the first action also
      // prevents an idle interval from turning into a burst of catch-up ticks.
      this.inputManager.init(this.canvas, this.player.activeWeaponSlot, this.deployed ? undefined : () => {
        this.deployed = true;
        eventBus.emit('game:deployed', {});
        this.gameLoop.start();
      });
      if (this.deployed) this.gameLoop.start();
      else this.render(1);
    });
  }

  private stopSimulation() {
    // Invalidate a pending start even if the weapon sprites are still loading.
    this.startGeneration++;
    this.gameLoop.stop();
    this.restraint = null;
    this.setDecoyAim(false);
    this.inputManager.destroy();
  }

  pause() {
    this.stopSimulation();
    soundSystem.suspend();
  }

  stop() {
    this.pause();
    soundSystem.dispose();
    this.unbindListeners.forEach(unbind => unbind());
    this.unbindListeners = [];
  }

  triggerReload() {
    this.restraint = null;
    const wasEmpty = this.player.ammo === 0;
    if (this.player.reload()) {
      const weapon = weaponRegistry.get(this.player.equippedWeaponId);
      const grip = getWeaponGrip(weapon.config);
      const gunPivot = gunPivotWorld(
        this.player.pos,
        this.player.playerAngle,
        this.player.adsProgress,
        grip
      );
      const gunAngle = this.player.gunAngle;
      const gunLength = weapon.config.render.gunLength;

      const magOriginX = gunPivot.x + Math.cos(gunAngle) * (gunLength * 0.4 - this.player.gunPushBack);
      const magOriginY = gunPivot.y + Math.sin(gunAngle) * (gunLength * 0.4 - this.player.gunPushBack);
      const variant = this.player.equippedWeaponId === 'pistol' ? 'pistol' : 'rifle';

      this.spawnMagazineDrop(magOriginX, magOriginY, gunAngle, wasEmpty, false, variant);
    }
  }

  private enemyTriggerReload(enemy: Enemy) {
    const wasEmpty = enemy.ammo === 0;
    if (!enemy.startReload()) return;

    const weapon = weaponRegistry.get(enemy.equippedWeaponId);
    const grip = getWeaponGrip(weapon.config);
    const gunPivot = gunPivotWorld(enemy.pos, enemy.playerAngle, enemy.adsProgress, grip);
    const gunAngle = enemy.gunAngle;
    const gunLength = weapon.config.render.gunLength;

    const magOriginX = gunPivot.x + Math.cos(gunAngle) * (gunLength * 0.4 - enemy.gunPushBack);
    const magOriginY = gunPivot.y + Math.sin(gunAngle) * (gunLength * 0.4 - enemy.gunPushBack);
    const variant = enemy.equippedWeaponId === 'pistol' ? 'pistol' : 'rifle';

    this.spawnMagazineDrop(magOriginX, magOriginY, gunAngle, wasEmpty, true, variant);
  }

  private spawnMagazineDrop(
    magOriginX: number,
    magOriginY: number,
    gunAngle: number,
    wasEmpty: boolean,
    emitIndicator: boolean = true,
    variant: 'rifle' | 'pistol' = 'rifle'
  ) {
    const isRight = Math.random() > 0.5;
    const dropAngle = gunAngle + (isRight ? Math.PI / 2 : -Math.PI / 2);
    const dropSpeed = 80 + Math.random() * 40;
    const dropVel = new Vector2(Math.cos(dropAngle), Math.sin(dropAngle)).mul(dropSpeed);

    const dropImage = wasEmpty ? this.rifleMagazineImage : this.rifleLoadedMagazineImage;
    this.magazines.push(
      new MagazineDrop(new Vector2(magOriginX, magOriginY), dropVel, dropImage, variant, !wasEmpty)
    );
    const maxMagazines = 40;
    if (this.magazines.length > maxMagazines) {
      this.magazines.splice(0, this.magazines.length - maxMagazines);
    }

    soundSystem.playMagDrop(new Vector2(magOriginX, magOriginY), this.player.pos, 0.4, emitIndicator);
  }

  private alertEnemies(pos: Vector2, radius: number, meterBump: number) {
    for (const enemy of this.enemies) {
      if (enemy.isDead) continue;
      if (enemy.pos.dist(pos) <= radius) {
        enemy.alertTo(pos, meterBump);
      }
    }
  }

  private alertEnemiesToGunshot(pos: Vector2, radius: number) {
    for (const enemy of this.enemies) {
      if (enemy.isDead) continue;
      if (enemy.pos.dist(pos) <= radius) {
        const wallCount = Pathfinder.countObstructingWalls(pos, enemy.pos, this.walls);
        const bump = wallCount === 0 ? 0.5 : wallCount === 1 ? 0.35 : 0.2;
        enemy.alertToGunshot(pos, bump);
      }
    }
  }

  private enemyTryShoot(enemy: Enemy, time: number) {
    if (enemy.isReloading || this.player.isDead || this.runStatus !== 'playing') return;

    const spread = this.getEnemySpread(enemy);
    if (!canFire(time, enemy.lastShotTime, enemy.fireRate)) return;

    if (enemy.ammo <= 0) {
      this.enemyTriggerReload(enemy);
      return;
    }

    const weapon = weaponRegistry.get(enemy.equippedWeaponId);
    const weaponStats = weapon.config.stats;
    const isPistol = enemy.equippedWeaponId === 'pistol';
    const grip = getWeaponGrip(weapon.config);
    const gunRoot = gunPivotWorld(enemy.pos, enemy.playerAngle, enemy.adsProgress, grip);
    const gunLength = weapon.config.render.gunLength;
    const aimSpread = (Math.random() - 0.5) * 2 * spread;
    const gunAngle = enemy.gunAngle + aimSpread;

    const bulletDir = new Vector2(Math.cos(gunAngle), Math.sin(gunAngle));
    const { muzzle, impact, target, wall } = traceShot(
      gunRoot, bulletDir, gunLength - enemy.gunPushBack, this.getEnvironmentSegments(), [this.player]
    );

    enemy.ammo--;
    enemy.lastShotTime = time;
    enemy.gunPushBack = 3;
    enemy.muzzleFlashTimer = 0.05;
    soundSystem.playGunshot(muzzle, this.player.pos, true, isPistol ? 'pistol' : 'rifle');

    if (enemy.ammo === 0) {
      this.enemyTriggerReload(enemy);
    }

    const damage = isPistol ? Math.min(8, weaponStats.damage) : 8;
    const bulletSpeed = isPistol ? weaponStats.bulletSpeed : 6000;

    if (target) {
      target.takeDamage(damage, enemy.pos.clone());
      soundSystem.playFleshImpact(impact, this.player.pos);
      this.spawnBloodAround(target.pos, target.radius, 0.8);
    } else if (wall) {
      this.processEnvironmentBulletImpact(impact, bulletDir, wall, this.player.pos);
    }
    this.bullets.push(new Bullet(muzzle, impact, bulletSpeed));
  }

  tryShoot(time: number) {
    this.restraint = null;
    if (this.player.shoot(time, this.getAccuracyAngle())) {
      const weapon = weaponRegistry.get(this.player.equippedWeaponId);
      const stats = weapon.config.stats;
      const grip = getWeaponGrip(weapon.config);
      const gunLength = weapon.config.render.gunLength;
      const gunAngle = this.player.gunAngle;

      this.muzzleFlashTimer = 0.05;
      this.visualRecoil = stats.recoil;
      this.cameraShake = Math.max(this.cameraShake, 0.7 * stats.recoil);
      this.shotsFired++;

      const gunPivot = gunPivotWorld(
        this.player.pos,
        this.player.playerAngle,
        this.player.adsProgress,
        grip
      );
      const recoiledPivot = new Vector2(
        gunPivot.x + Math.cos(gunAngle) * -this.player.gunPushBack,
        gunPivot.y + Math.sin(gunAngle) * -this.player.gunPushBack
      );

      const bulletDir = new Vector2(Math.cos(gunAngle), Math.sin(gunAngle));
      const { muzzle, impact, target: hitEnemy, wall } = traceShot(
        gunPivot, bulletDir, gunLength - this.player.gunPushBack, this.getEnvironmentSegments(), this.enemies
      );
      this.alertEnemiesToGunshot(this.player.pos, stats.alertRadius);

      const ejectCasing = () => {
        const casingEjectAngle = gunAngle + Math.PI / 2 + (Math.random() - 0.5) * 0.5;
        const casingSpeed = 300 + Math.random() * 150;
        const casingVel = new Vector2(Math.cos(casingEjectAngle), Math.sin(casingEjectAngle)).mul(casingSpeed);
        const casingOrigin = new Vector2(
          recoiledPivot.x + Math.cos(gunAngle) * (gunLength * 0.3 - this.player.gunPushBack),
          recoiledPivot.y + Math.sin(gunAngle) * (gunLength * 0.3 - this.player.gunPushBack)
        );
        this.casings.push(new Casing(casingOrigin, casingVel, this.casingImage, false));
        const maxCasings = 200;
        if (this.casings.length > maxCasings) {
          this.casings.splice(0, this.casings.length - maxCasings);
        }
      };

      if (hitEnemy) {
        hitEnemy.takeDamage(stats.damage, bulletDir, stats.knockback, this.player.pos);
        this.shotsHit++;
        this.hitmarkerDuration = hitEnemy.isDead ? 0.26 : 0.16;
        this.hitmarkerTimer = this.hitmarkerDuration;
        this.hitmarkerIsKill = hitEnemy.isDead;
        soundSystem.playHitmarker(hitEnemy.isDead);
        soundSystem.playFleshImpact(impact, this.player.pos, false);
        this.spawnBloodAround(hitEnemy.pos, hitEnemy.radius);
        if (hitEnemy.isDead) {
          this.emitStats();
        }
      } else if (wall) {
        this.processEnvironmentBulletImpact(impact, bulletDir, wall, this.player.pos, false);
      }

      this.bullets.push(new Bullet(muzzle, impact, stats.bulletSpeed));
      eventBus.emit('bullet:fired', {
        position: muzzle,
        direction: bulletDir,
        speed: stats.bulletSpeed,
      });
      ejectCasing();

      if (this.player.ammo === 0) {
        this.triggerReload();
      }
    } else if (this.player.ammo === 0 && !this.player.isReloading) {
      this.triggerReload();
    }
  }

  getTargetBaseAccuracy(): number {
    let accuracyAngle = Math.PI / 48;
    const isMoving = this.inputManager.input.w || this.inputManager.input.a || this.inputManager.input.s || this.inputManager.input.d;

    if (this.player.isADS) {
      if (isMoving) {
        accuracyAngle = Math.PI / 48;
      } else {
        accuracyAngle = Math.PI / 120;
      }
    } else if (isMoving) {
      accuracyAngle = Math.PI / 16;
    }
    return accuracyAngle;
  }

  getAccuracyAngle(): number {
    const weapon = weaponRegistry.get(this.player.equippedWeaponId);
    const spread = weapon.config.stats.accuracySpread;
    return (this.currentBaseAccuracy + this.player.accuracyPenalty) * spread;
  }

  private getEnvironmentSegments(): LineSegment[] {
    const segments = [...this.walls];
    for (const cab of this.largeCabinets) {
      segments.push(...cab.getSegments());
    }
    return segments;
  }

  private getEnemySpread(enemy: Enemy): number {
    const isADS = enemy.adsProgress > 0.5;
    const isMoving = enemy.isCombatMoving;

    if (isADS) {
      return isMoving ? Math.PI / 48 : Math.PI / 120;
    }

    return isMoving ? Math.PI / 16 : Math.PI / 48;
  }

  private clampMoveByWalls(pos: Vector2, radius: number, dir: Vector2, maxDist: number): number {
    let safeDist = maxDist;
    for (const wall of this.walls) {
      const hit = Raycaster.getIntersection(pos, dir, wall);
      if (hit && hit.param > 0) {
        const allowed = hit.param - radius - 0.1;
        if (allowed < safeDist) {
          safeDist = Math.max(0, allowed);
        }
      }
    }
    return safeDist;
  }

  private resolveCircleWallCollision(pos: Vector2, radius: number) {
    for (const wall of this.walls) {
      const ab = wall.p2.sub(wall.p1);
      const abMagSq = ab.magSq();
      if (abMagSq === 0) continue;
      const p_a = pos.sub(wall.p1);
      let t = p_a.dot(ab) / abMagSq;
      t = Math.max(0, Math.min(1, t));
      const closestPoint = wall.p1.add(ab.mul(t));

      const distSq = pos.distSq(closestPoint);
      if (distSq < radius * radius && distSq > 0) {
        const dist = Math.sqrt(distSq);
        const pushDist = radius - dist;
        const pushDir = pos.sub(closestPoint).normalize();
        pos.x += pushDir.x * pushDist;
        pos.y += pushDir.y * pushDist;

        if (wall.isDoor && wall.id) {
          this.map.pushDoor(wall.id, pushDir, pushDist, closestPoint);
        }
      }
    }
  }

  private resolveCircleCabinetCollision(
    pos: Vector2,
    radius: number,
    cabinets: Array<{ pos: Vector2; w: number; h: number }>
  ) {
    for (const cab of cabinets) {
      const minX = cab.pos.x - cab.w / 2;
      const maxX = cab.pos.x + cab.w / 2;
      const minY = cab.pos.y - cab.h / 2;
      const maxY = cab.pos.y + cab.h / 2;

      const closestX = Math.max(minX, Math.min(pos.x, maxX));
      const closestY = Math.max(minY, Math.min(pos.y, maxY));
      const dx = pos.x - closestX;
      const dy = pos.y - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq >= radius * radius) continue;

      if (distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const overlap = radius - dist;
        pos.x += (dx / dist) * overlap;
        pos.y += (dy / dist) * overlap;
      } else {
        const leftPen = pos.x - minX;
        const rightPen = maxX - pos.x;
        const topPen = pos.y - minY;
        const bottomPen = maxY - pos.y;
        const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
        if (minPen === leftPen) pos.x = minX - radius;
        else if (minPen === rightPen) pos.x = maxX + radius;
        else if (minPen === topPen) pos.y = minY - radius;
        else pos.y = maxY + radius;
      }
    }
  }

  spawnBloodAround(pos: Vector2, radius: number, intensity: number = 1) {
    this.bloodSplatters.push(BloodSplatter.createAround(pos, radius, intensity, this.walls));
    this.trimBloodSplatters();
  }

  private trimBloodSplatters() {
    const maxSplatters = 400;
    if (this.bloodSplatters.length > maxSplatters) {
      this.bloodSplatters.splice(0, this.bloodSplatters.length - maxSplatters);
    }
  }

  spawnBloodSplatter(pos: Vector2, sprayDir?: Vector2, intensity: number = 1) {
    this.bloodSplatters.push(BloodSplatter.createAt(pos, sprayDir, intensity));
    this.trimBloodSplatters();
  }

  private processEnvironmentBulletImpact(
    hitPos: Vector2,
    bulletDir: Vector2,
    closestWall: LineSegment,
    listenerPos: Vector2,
    emitIndicator: boolean = true
  ) {
    const oppositeDir = bulletDir.mul(-1);
    let impactColor = undefined;
    if (closestWall.isDoor || closestWall.isBrokenDoor) impactColor = '#8b5a2b';
    else if (closestWall.isWindow) impactColor = '#add8e6';
    else if (closestWall.isLargeCabinet) impactColor = '#D3CDBB';

    this.spawnDebris(hitPos, oppositeDir, impactColor, emitIndicator);

    if (!closestWall.isWindow) {
      soundSystem.playWallHit(hitPos, listenerPos, emitIndicator);
    }

    if (closestWall.isBreakable || closestWall.isDoor || closestWall.isWindow) {
      if (closestWall.isDoor || closestWall.isBrokenDoor) {
        this.map.applyBulletForceToDoor(closestWall, hitPos, bulletDir);
      }
      let detachedChunks: DetachedChunk[] = [];

      if (closestWall.isWindow && closestWall.id) {
        const baseId = closestWall.id.split('_').slice(0, 2).join('_');
        const windowSegments = this.map.getSegments().filter(s => s.id?.startsWith(baseId) && s.isWindow);
        let totalLen = 0;
        for (const s of windowSegments) {
          totalLen += s.p1.dist(s.p2);
        }
        const seed = parseInt(baseId.split('_')[1], 10) || 0;
        const rand = Math.abs(Math.sin(seed * 12.9898)) % 1;
        const shotsToBreak = 2 + Math.floor(rand * 3);
        const lengthThreshold = 40.1 - (shotsToBreak - 1) * 2;

        if (totalLen <= lengthThreshold) {
          detachedChunks = this.map.shatterWindow(baseId);
          soundSystem.playGlassShatter(hitPos, listenerPos, emitIndicator);
          this.alertEnemies(hitPos, 340, 0.45);
        } else {
          const res = this.map.breakWallChunk(closestWall, hitPos, 2);
          detachedChunks = res.detachedChunks;
          soundSystem.playGlassCrack(hitPos, listenerPos, emitIndicator);
          this.alertEnemies(hitPos, 180, 0.25);
        }
      } else {
        const res = this.map.damageWallOrDoorSpot(closestWall, hitPos, bulletDir, 15);
        detachedChunks = res.detachedChunks;
      }

      if (detachedChunks && detachedChunks.length > 0) {
        for (const chunk of detachedChunks) {
          const p1 = chunk.p1;
          const p2 = chunk.p2;
          const center = new Vector2((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
          const dir = p2.sub(p1).normalize();
          const len = p1.dist(p2);
          const thickness = 4;

          const v1 = new Vector2(-len / 2, -thickness / 2);
          const v2 = new Vector2(len / 2, -thickness / 2);
          const v3 = new Vector2(len / 2, thickness / 2);
          const v4 = new Vector2(-len / 2, thickness / 2);

          const chunkVel = bulletDir.mul(100).add(new Vector2((Math.random() - 0.5) * 50, (Math.random() - 0.5) * 50));
          let debrisColor = undefined;
          if (chunk.isDoor) debrisColor = '#8b5a2b';
          else if (closestWall.isWindow) debrisColor = '#add8e6';

          const isDoorChunk = chunk.isDoor;
          const customVertices = isDoorChunk ? [v1, v2, v3, v4] : undefined;
          const debris = new Debris(center, chunkVel, len / 2, debrisColor, customVertices, chunk.hasHandle);
          debris.rotation = Math.atan2(dir.y, dir.x);

          this.debrisList.push(debris);
        }
      }
    } else if (closestWall.isLargeCabinet && closestWall.cabinet) {
      const cab = closestWall.cabinet as LargeCabinet;
      const localSeg = closestWall.localSeg;
      if (cab && localSeg) {
        cab.dent(localSeg, hitPos, bulletDir, 1, 1);
      }
    } else if (!closestWall.isDoor) {
      this.map.dentWallChunk(closestWall, hitPos, bulletDir, 1, 1);
    }
    // Later shots and actors in this same tick should see the new opening.
    this.walls = this.map.getSegments();
  }

  spawnDebris(pos: Vector2, normal?: Vector2, color?: string, emitIndicatorOnBounce: boolean = true) {
    const numDebris = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < numDebris; i++) {
      let dirAngle: number;
      if (normal) {
        const baseAngle = Math.atan2(normal.y, normal.x);
        dirAngle = baseAngle + (Math.random() - 0.5) * (Math.PI * 0.7);
      } else {
        dirAngle = Math.random() * Math.PI * 2;
      }

      const speed = 80 + Math.random() * 260;
      const vel = new Vector2(Math.cos(dirAngle), Math.sin(dirAngle)).mul(speed);
      const size = 1.0 + Math.random() * 2.0;

      this.debrisList.push(new Debris(pos, vel, size, color, undefined, undefined, emitIndicatorOnBounce));
    }

    const maxDebris = 300;
    if (this.debrisList.length > maxDebris) {
      this.debrisList.splice(0, this.debrisList.length - maxDebris);
    }
  }

  update(dt: number) {
    if (this.runStatus !== 'playing') return;
    this.map.update(dt, this.player.pos);
    this.walls = this.map.getSegments();
    this.currentBaseAccuracy += (this.getTargetBaseAccuracy() - this.currentBaseAccuracy) * 10 * dt;

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
    }
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    }
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    }
    for (let i = this.damageIndicators.length - 1; i >= 0; i--) {
      this.damageIndicators[i].timer -= dt;
      if (this.damageIndicators[i].timer <= 0) {
        this.damageIndicators.splice(i, 1);
      }
    }
    if (this.cameraShake > 0) {
      this.cameraShake = Math.max(0, this.cameraShake - this.cameraShake * 14 * dt - 0.5 * dt);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.pos.y -= 18 * dt;
      ft.timer -= dt;
      if (ft.timer <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }

    this.soundIndicator.update(dt);

    this.visualRecoil += (0 - this.visualRecoil) * 15 * dt;

    if (this.player.isDead) {
      this.deathDelayTimer -= dt;
      if (this.deathDelayTimer <= 0) {
        this.finishRun('dead');
        return;
      }
    }

    const firePress = this.inputManager.takeFirePress();
    this.inputManager.updateWorldMousePos(
      this.cameraPos, this.cameraZoom, this.canvas.width, this.canvas.height, this.player.pos,
      firePress ?? this.inputManager.screenMousePos
    );

    const obstacles = this.getEnvironmentSegments();
    this.player.update(
      dt,
      this.inputManager.input,
      this.inputManager.mousePos,
      this.walls,
      this.getAccuracyAngle(),
      this.map,
      obstacles
    );
    for (let i = this.decoys.length - 1; i >= 0; i--) {
      const decoy = this.decoys[i];
      decoy.update(dt, obstacles, pos => this.pulseDecoy(pos));
      if (decoy.expired) this.decoys.splice(i, 1);
    }

    this.simulationTime += dt;
    const time = this.simulationTime;

    const holdingAuto = this.inputManager.input.isMouseDown &&
      weaponRegistry.get(this.player.equippedWeaponId).config.stats.fireMode === 'auto';
    if (!this.player.isDead && (firePress || holdingAuto)) this.tryShoot(time);

    const allCabinets = [...this.smallCabinets, ...this.largeCabinets];

    // Warn about the guard closest to confirming a sighting. No location,
    // identity or count of unseen observers crosses into the HUD.
    let exposure = 0;
    for (const enemy of this.enemies) {
      enemy.update(
        dt,
        this.walls,
        this.player,
        this.largeCabinets,
        time,
        () => this.enemyTryShoot(enemy, time),
        this.map,
        allCabinets
      );

      exposure = Math.max(exposure, enemy.exposurePercent);
      if (enemy.isDead && !enemy.hasDroppedGun) {
        enemy.hasDroppedGun = true;
        this.spawnBloodAround(enemy.pos, enemy.radius, 1.4);
        this.gunDrops.push(new GunDrop(enemy.pos.clone(), weaponRegistry.get(enemy.equippedWeaponId)));
      }
    }

    if (this.player.isDead) exposure = 0;
    if (exposure !== this.exposure) {
      this.exposure = exposure;
      eventBus.emit('game:exposureChanged', exposure);
    }

    const { itemReached, bodyReached } = this.player.updatePickupAnimation(dt);

    const { handleReached } = this.player.updateDoorAnimation(dt, this.map);
    if (handleReached && this.player.doorAnim) {
      this.map.interactDoorById(
        this.player.doorAnim.doorId,
        this.player.pos.x,
        this.player.pos.y
      );
    }

    if (itemReached && this.pendingPickupGun) {
      const gun = this.pendingPickupGun;
      this.player.pickupDroppedWeapon(gun.weapon.config.id, gun.ammoAmount);
      this.spawnFloatingText(gun.pos, `+${gun.ammoAmount} ${gun.ammoType.toUpperCase()}`, '#f5f5f5');
      this.gunDrops = this.gunDrops.filter((gun) => gun !== this.pendingPickupGun);
      this.pendingPickupGun = null;
      const handPos = this.player.getPickupHandWorldPos();
      soundSystem.playMagDrop(handPos ?? this.player.pos, this.player.pos, 0.35, false);
    }

    if (itemReached && this.pendingPickupCash) {
      this.pendingPickupCash.isBeingPickedUp = true;
      this.pendingPickupCash.parentCabinet = null;
      const handPos = this.player.getPickupHandWorldPos();
      if (handPos) {
        this.pendingPickupCash.pos = handPos;
      }
    }

    if (bodyReached && this.pendingPickupCash) {
      const value = this.pendingPickupCash.getValue();
      this.player.money += value;
      this.cashes = this.cashes.filter((cash) => cash !== this.pendingPickupCash);
      this.pendingPickupCash = null;
      soundSystem.playCashPickup();
      eventBus.emit('player:moneyChanged', { money: this.player.money });
      this.emitStats();
      this.spawnFloatingText(this.player.pos.add(new Vector2(0, -14)), `+$${value}`, '#8de086');
    }

    if (this.pendingPickupCash?.isBeingPickedUp) {
      const handPos = this.player.getPickupHandWorldPos();
      if (handPos) {
        this.pendingPickupCash.pos = handPos;
      }
    }

    if (itemReached && this.pendingPickupMedkit) {
      this.pendingPickupMedkit.isBeingPickedUp = true;
      this.pendingPickupMedkit.parentCabinet = null;
      const handPos = this.player.getPickupHandWorldPos();
      if (handPos) {
        this.pendingPickupMedkit.pos = handPos;
      }
    }

    if (bodyReached && this.pendingPickupMedkit) {
      const healAmount = Math.min(this.pendingPickupMedkit.healAmount, this.player.maxHealth - this.player.health);
      const healed = this.player.heal(healAmount);
      this.medkits = this.medkits.filter((medkit) => medkit !== this.pendingPickupMedkit);
      this.pendingPickupMedkit = null;
      if (healed) {
        soundSystem.playMedkitPickup();
        this.spawnFloatingText(this.player.pos.add(new Vector2(0, -14)), `+${healAmount} HP`, '#ff8a8a');
      }
    }

    if (this.pendingPickupMedkit?.isBeingPickedUp) {
      const handPos = this.player.getPickupHandWorldPos();
      if (handPos) {
        this.pendingPickupMedkit.pos = handPos;
      }
    }

    for (const b of this.bullets) {
      b.update(dt, this.walls);
    }
    this.bullets = this.bullets.filter(b => b.active);

    // Cabinets collide with both player and living enemies; defer wall resolution until after cabinet-vs-cabinet settling
    for (const cab of this.smallCabinets) {
      cab.update(dt, this.walls, this.player, true);
      for (const enemy of this.enemies) {
        if (enemy.isDead) continue;
        cab.update(dt, this.walls, enemy, true);
      }
    }
    for (const cab of this.largeCabinets) {
      cab.update(dt, this.walls, this.player, true);
      for (const enemy of this.enemies) {
        if (enemy.isDead) continue;
        cab.update(dt, this.walls, enemy, true);
      }
    }

    // Resolve cabinet-vs-cabinet overlaps (2 passes so chains settle), weighted inversely by area
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < allCabinets.length; i++) {
        const a = allCabinets[i];
        const areaA = Math.max(1, a.w * a.h);
        const invA = 1 / areaA;
        for (let j = i + 1; j < allCabinets.length; j++) {
          const b = allCabinets[j];
          const overlapX = (a.w + b.w) / 2 - Math.abs(b.pos.x - a.pos.x);
          const overlapY = (a.h + b.h) / 2 - Math.abs(b.pos.y - a.pos.y);
          if (overlapX <= 0 || overlapY <= 0) continue;

          const areaB = Math.max(1, b.w * b.h);
          const invB = 1 / areaB;
          const totalInv = invA + invB;
          const ratioA = invA / totalInv;
          const ratioB = invB / totalInv;

          if (overlapX < overlapY) {
            const dx = b.pos.x - a.pos.x;
            const sign = dx === 0 ? 1 : Math.sign(dx);
            a.pos.x -= sign * overlapX * ratioA;
            b.pos.x += sign * overlapX * ratioB;
          } else {
            const dy = b.pos.y - a.pos.y;
            const sign = dy === 0 ? 1 : Math.sign(dy);
            a.pos.y -= sign * overlapY * ratioA;
            b.pos.y += sign * overlapY * ratioB;
          }
        }
      }
      for (const cab of allCabinets) {
        cab.resolveWalls(this.walls);
      }
    }

    // Re-clamp player and living enemies against cabinets (without re-pushing them) and walls
    this.resolveCircleCabinetCollision(this.player.pos, this.player.radius, allCabinets);
    this.resolveCircleWallCollision(this.player.pos, this.player.radius);
    for (const enemy of this.enemies) {
      if (enemy.isDead) continue;
      this.resolveCircleCabinetCollision(enemy.pos, enemy.radius, allCabinets);
      this.resolveCircleWallCollision(enemy.pos, enemy.radius);
    }

    // Enemy vs enemy separation so chasing enemies do not stack on the same pixel
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (a.isDead) continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j];
        if (b.isDead) continue;
        const distSq = a.pos.distSq(b.pos);
        const minD = a.radius + b.radius;
        if (distSq >= minD * minD || distSq <= 0.0001) continue;
        const dist = Math.sqrt(distSq);
        const overlap = minD - dist;
        const pushDir = a.pos.sub(b.pos).normalize();
        const negDir = pushDir.mul(-1);
        const pushA = this.clampMoveByWalls(a.pos, a.radius, pushDir, overlap * 0.5);
        const pushB = this.clampMoveByWalls(b.pos, b.radius, negDir, overlap * 0.5);
        a.pos = a.pos.add(pushDir.mul(pushA));
        b.pos = b.pos.add(negDir.mul(pushB));
      }
    }

    // Player vs enemy: equal weight, wall-clamped so neither can be pushed through walls.
    // Dead enemies are inert and can be walked over freely.
    for (const enemy of this.enemies) {
      if (enemy.isDead) continue;
      const distSq = this.player.pos.distSq(enemy.pos);
      const minD = this.player.radius + enemy.radius;
      if (distSq >= minD * minD || distSq <= 0.0001) continue;

      const dist = Math.sqrt(distSq);
      let overlap = minD - dist;
      const pushDir = this.player.pos.sub(enemy.pos).normalize();
      const enemyPushDir = pushDir.mul(-1);

      let enemyPush = this.clampMoveByWalls(enemy.pos, enemy.radius, enemyPushDir, overlap * 0.5);
      let playerPush = this.clampMoveByWalls(this.player.pos, this.player.radius, pushDir, overlap * 0.5);

      overlap -= enemyPush + playerPush;
      if (overlap > 0.001) {
        const extraPlayer = this.clampMoveByWalls(this.player.pos, this.player.radius, pushDir, overlap);
        playerPush += extraPlayer;
        overlap -= extraPlayer;

        if (overlap > 0.001) {
          enemyPush += this.clampMoveByWalls(enemy.pos, enemy.radius, enemyPushDir, overlap);
        }
      }

      enemy.pos = enemy.pos.add(enemyPushDir.mul(enemyPush));
      this.player.pos = this.player.pos.add(pushDir.mul(playerPush));

      this.resolveCircleWallCollision(this.player.pos, this.player.radius);
      this.resolveCircleWallCollision(enemy.pos, enemy.radius);
    }

    for (const debris of this.debrisList) {
      debris.update(dt, this.walls, this.player.pos);
      if (!debris.isDoorDebris) {
        const distSq = this.player.pos.distSq(debris.pos);
        const pushRadius = this.player.radius + debris.size;
        if (distSq < pushRadius * pushRadius && distSq > 0) {
          const dist = Math.sqrt(distSq);
          const pushDir = debris.pos.sub(this.player.pos).normalize();

          let overlap = pushRadius - dist;
          let safeOverlap = overlap;
          for (const wall of this.walls) {
            const hit = Raycaster.getIntersection(debris.pos, pushDir, wall);
            if (hit && hit.param > 0 && hit.param < safeOverlap) {
              safeOverlap = Math.max(0, hit.param - 0.1);
            }
          }
          if (safeOverlap > 0) {
            debris.pos = debris.pos.add(pushDir.mul(safeOverlap));
          }

          const pushSpeed = 10 + overlap * 5;
          debris.vel = debris.vel.add(pushDir.mul(pushSpeed));
          if (debris.vel.mag() > 60) {
            debris.vel = debris.vel.normalize().mul(60);
          }
          debris.isLanded = false;
          debris.rotationSpeed += (Math.random() - 0.5) * 4;
        }
      }
    }

    for (const casing of this.casings) {
      casing.update(dt, this.walls, this.player.pos);

      const distSq = this.player.pos.distSq(casing.pos);
      const pushRadius = this.player.radius + 2;
      if (distSq < pushRadius * pushRadius && distSq > 0) {
        const dist = Math.sqrt(distSq);
        const pushDir = casing.pos.sub(this.player.pos).normalize();

        let overlap = pushRadius - dist;
        let safeOverlap = overlap;
        for (const wall of this.walls) {
          const hit = Raycaster.getIntersection(casing.pos, pushDir, wall);
          if (hit && hit.param > 0 && hit.param < safeOverlap) {
            safeOverlap = Math.max(0, hit.param - 0.1);
          }
        }
        if (safeOverlap > 0) {
          casing.pos = casing.pos.add(pushDir.mul(safeOverlap));
        }

        const pushSpeed = 100 + overlap * 50;
        casing.vel = casing.vel.add(pushDir.mul(pushSpeed));
        if (casing.vel.mag() > 400) {
          casing.vel = casing.vel.normalize().mul(400);
        }
        casing.isLanded = false;
        casing.rotationSpeed += (Math.random() - 0.5) * 30;
      }
    }

    for (const mag of this.magazines) {
      mag.update(dt, this.walls);
    }

    for (const cash of this.cashes) cash.update();
    for (const medkit of this.medkits) medkit.update();
    this.updateInteractions(dt);
    if (this.waypoint && reachedWaypoint(
      this.player.pos, this.waypoint, this.player.radius + 24, this.walls, this.largeCabinets,
    )) {
      this.waypoint = null;
    }
    this.updateNavigation();

    // Entity vs Entity Collisions (skip allocation and loop when all props are landed)
    let anyPropMoving = false;
    for (const d of this.debrisList) {
      if (!d.isLanded) {
        anyPropMoving = true;
        break;
      }
    }
    if (!anyPropMoving) {
      for (const c of this.casings) {
        if (!c.isLanded) {
          anyPropMoving = true;
          break;
        }
      }
    }
    if (!anyPropMoving) {
      for (const m of this.magazines) {
        if (!m.isLanded) {
          anyPropMoving = true;
          break;
        }
      }
    }

    if (anyPropMoving) {
      interface PhysProp {
        pos: Vector2;
        vel: Vector2;
        isLanded: boolean;
        rotationSpeed: number;
      }
      const physEntities: { obj: PhysProp; radius: number; mass: number }[] = [];
      for (const d of this.debrisList) physEntities.push({ obj: d, radius: d.size, mass: d.size * d.size });
      for (const c of this.casings) physEntities.push({ obj: c, radius: 2, mass: 4 });
      for (const m of this.magazines) physEntities.push({ obj: m, radius: 4, mass: 20 });

      for (let i = 0; i < physEntities.length; i++) {
        const entA = physEntities[i];
        if (entA.obj.isLanded) continue;

        for (let j = 0; j < physEntities.length; j++) {
          if (i === j) continue;
          const entB = physEntities[j];
          if (!entB.obj.isLanded && j < i) continue;

          const a = entA.obj;
          const b = entB.obj;

          const distSq = a.pos.distSq(b.pos);
          const minD = entA.radius + entB.radius;
          if (distSq < minD * minD && distSq > 0.0001) {
            const dist = Math.sqrt(distSq);
            const overlap = minD - dist;
            const pushDir = a.pos.sub(b.pos).normalize();

            const massA = entA.mass;
            const massB = entB.mass;
            const totalMass = massA + massB;
            const ratioA = massB / totalMass;
            const ratioB = massA / totalMass;

            a.pos = a.pos.add(pushDir.mul(overlap * ratioA));
            b.pos = b.pos.sub(pushDir.mul(overlap * ratioB));

            const relVel = a.vel.sub(b.vel);
            const velAlongNormal = relVel.dot(pushDir);

            if (velAlongNormal < 0) {
              const restitution = 0.5;
              const impulse = (-(1 + restitution) * velAlongNormal) / (1 / massA + 1 / massB);
              const impulseVec = pushDir.mul(impulse);

              a.vel = a.vel.add(impulseVec.mul(1 / massA));
              b.vel = b.vel.sub(impulseVec.mul(1 / massB));

              a.isLanded = false;
              b.isLanded = false;

              a.rotationSpeed += (Math.random() - 0.5) * 5;
              b.rotationSpeed += (Math.random() - 0.5) * 5;
            }
          }
        }
      }
    }

    // Camera follow
    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    const lookAhead = this.inputManager.mousePos.sub(this.player.pos).mul(0.2);
    const targetCamPos = this.player.pos.add(lookAhead).sub(new Vector2(cx, cy));
    this.cameraPos = this.cameraPos.add(targetCamPos.sub(this.cameraPos).mul(5 * dt));
  }

  render(alpha: number) {
    const shakeX = this.shakeEnabled && this.cameraShake > 0.05 ? (Math.random() - 0.5) * 2 * this.cameraShake : 0;
    const shakeY = this.shakeEnabled && this.cameraShake > 0.05 ? (Math.random() - 0.5) * 2 * this.cameraShake : 0;
    this.renderSystem.render(
      {
        player: this.player,
        enemies: this.enemies,
        restrainedGuards: this.restrainedGuards,
        bullets: this.bullets,
        debrisList: this.debrisList,
        casings: this.casings,
        magazines: this.magazines,
        gunDrops: this.gunDrops,
        medkits: this.medkits,
        decoys: this.decoys,
        decoyTarget: this.aimingDecoy ? this.getDecoyTarget() : null,
        bloodSplatters: this.bloodSplatters,
        smallCabinets: this.smallCabinets,
        largeCabinets: this.largeCabinets,
        cashes: this.cashes,
        walls: this.walls,
        interactions: this.interactions,
        extractionZone: this.extractionZone,
        floatingTexts: this.floatingTexts,
        cameraPos: new Vector2(this.cameraPos.x + shakeX, this.cameraPos.y + shakeY),
        cameraZoom: this.cameraZoom,
        muzzleFlashTimer: this.muzzleFlashTimer,
        visualRecoil: this.visualRecoil,
        devMode: this.devMode,
        accuracyAngle: this.getAccuracyAngle(),
        soundFlashes: this.soundIndicator.flashes,
        playerWeapon: weaponRegistry.get(this.player.equippedWeaponId),
        enemyWeapon: weaponRegistry.get('assault_rifle'),
        enemyWeapons: {
          assault_rifle: weaponRegistry.get('assault_rifle'),
          pistol: weaponRegistry.get('pistol'),
        },
        mapSize: {
          width: this.map.width * this.map.tileSize,
          height: this.map.height * this.map.tileSize,
        },
        wallsVersion: this.map.wallsVersion,
        spawnRoomRect: {
          x: this.map.spawnRoom.x * this.map.tileSize,
          y: this.map.spawnRoom.y * this.map.tileSize,
          w: this.map.spawnRoom.w * this.map.tileSize,
          h: this.map.spawnRoom.h * this.map.tileSize,
        },
        extractionRoomRect: this.extractionRoomRect,
        damageIndicators: this.damageIndicators,
        hitmarkerTimer: this.hitmarkerTimer,
        hitmarkerDuration: this.hitmarkerDuration,
        hitmarkerIsKill: this.hitmarkerIsKill,
        damageFlashTimer: this.damageFlashTimer,
        reducedFlashes: this.reducedFlashes,
        showReticle: this.dynamicReticle && !this.inputManager.awaitingAction && !this.player.isDead &&
          this.inputManager.pointerOverCanvas && this.inputManager.screenMousePos !== null,
        screenMousePos: this.inputManager.screenMousePos ?? new Vector2(this.canvas.width / 2, this.canvas.height / 2),
        simTime: this.simulationTime,
      },
      alpha
    );
  }
}
