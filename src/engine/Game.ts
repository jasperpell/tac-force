import type { DetachedChunk } from './Map';
import { canReach } from './Clearance';
import { Player } from '../entities/Player';
import { Enemy } from '../entities/Enemy';
import { Bullet } from '../entities/Bullet';
import { Debris } from '../entities/Debris';
import { Casing } from '../entities/Casing';
import { Vector2 } from './Vector2';
import { Raycaster } from './Raycaster';
import { canFire, traceShot } from './Shot';
import { resolveWallContacts, separateBodies } from './BodyCollision';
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
import { soundSystem } from './SoundSystem';
import { Map, getDoorApproachPos, getDoorHandlePos } from './Map';
import type { Room } from './MapGenerator';
import { eventBus } from './EventBus';
import type { RunStats } from './EventBus';
import { InputManager } from './InputManager';
import { GameLoop } from './GameLoop';
import { RenderSystem } from './RenderSystem';
import type { ExtractionZone, FloatingText } from './RenderSystem';
import { SoundIndicator } from './SoundIndicator';
import { Pathfinder } from './Pathfinder';
import { overlaps, segmentBounds } from './Placement';
import { weaponRegistry } from '../assets/3d-models/WeaponRegistry';
import type { WeaponId } from '../assets/3d-models/types';
import { barrelOffset, fitBarrel } from './Barrel';
import { getWeaponGrip, gunLocalToWorld, gunPivotWorld } from '../assets/3d-models/gripPose';

export type RunStatus = 'playing' | 'dead' | 'extracted';

export interface GameOptions {
  floor?: number;
  bankedCash?: number;
}

export class Game {
  player: Player;
  enemies: Enemy[] = [];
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
  floatingTexts: FloatingText[] = [];
  private pendingPickup: { kind: 'cash'; item: Cash } | { kind: 'ammo'; item: GunDrop } | { kind: 'heal'; item: Medkit } | null = null;
  walls: LineSegment[] = [];
  map: Map;
  extractionZone: ExtractionZone;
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
  muzzleFlashPos = new Vector2(0, 0);
  visualRecoil: number = 0;
  cameraShake: number = 0;
  hitmarkerTimer: number = 0;
  hitmarkerDuration: number = 0.16;
  hitmarkerIsKill: boolean = false;
  damageFlashTimer: number = 0;
  damageIndicators: Array<{ sourcePos: Vector2; timer: number; duration: number }> = [];
  devMode: boolean = false;
  soundIndicator: SoundIndicator = new SoundIndicator();

  floor: number = 1;
  bankedCash: number = 0;
  runStatus: RunStatus = 'playing';
  totalCash: number = 0;
  shotsFired: number = 0;
  shotsHit: number = 0;
  timesSpotted: number = 0;

  private unbindListeners: Array<() => void> = [];
  private startGeneration = 0;
  private simulationTime = 0;
  private deathDelayTimer = 0;
  constructor(canvas: HTMLCanvasElement, options: GameOptions = {}) {
    this.canvas = canvas;
    this.floor = options.floor ?? 1;
    this.bankedCash = options.bankedCash ?? 0;

    this.map = new Map(32, 32);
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

    // Each low cabinet has a 50% chance to have cash on top of it.
    // Low Cabinet 1 (0.5x0.5 tiles) gets 1 cash, Low Cabinet 2 (1x0.5 tiles) can get 1 or 2.
    const cabinetCashMargin = 5; // keep cash inset from the cabinet's edges
    for (const cab of this.smallCabinets) {
      if (Math.random() >= 0.5) continue;

      const is2x1 = Math.max(cab.w, cab.h) > 30;
      const cashCount = is2x1 ? (Math.random() < 0.5 ? 1 : 2) : 1;
      const halfW = Math.max(cab.w / 2 - cabinetCashMargin, 0);
      const halfH = Math.max(cab.h / 2 - cabinetCashMargin, 0);

      for (let i = 0; i < cashCount; i++) {
        // Two stacks share a long cabinet. Keep each on its own half with a gap.
        const side = i === 0 ? -1 : 1;
        const x = cashCount === 2 && cab.w > cab.h ? side * (0.5 + Math.random() * 0.5) : Math.random() * 2 - 1;
        const y = cashCount === 2 && cab.h > cab.w ? side * (0.5 + Math.random() * 0.5) : Math.random() * 2 - 1;
        const cashX = cab.pos.x + x * halfW;
        const cashY = cab.pos.y + y * halfH;
        const cash = new Cash(new Vector2(cashX, cashY));
        cash.setParentCabinet(cab);
        this.cashes.push(cash);
      }
    }
    // A floor should still offer loot if every cabinet rolled empty.
    if (this.cashes.length === 0) {
      const cabinet = this.smallCabinets[Math.floor(Math.random() * this.smallCabinets.length)];
      const cash = new Cash((cabinet?.pos ?? this.extractionZone.center).clone());
      if (cabinet) cash.setParentCabinet(cabinet);
      this.cashes.push(cash);
    }
    this.totalCash = this.cashes.reduce((sum, cash) => sum + cash.getValue(), 0);

    // Spawn 2-3 medkits across non-spawn rooms (preferring empty low cabinets when available)
    const medkitTarget = 2 + Math.floor(Math.random() * 2);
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
        const medkit = new Medkit(cab.pos.clone());
        medkit.setParentCabinet(cab);
        this.medkits.push(medkit);
        continue;
      }
      if (spawnRooms.length === 0) break;
      for (let attempt = 0; attempt < 40; attempt++) {
        const room = spawnRooms[Math.floor(Math.random() * spawnRooms.length)];
        const mx = (room.x + 0.5 + Math.random() * Math.max(0.1, room.w - 1)) * ts;
        const my = (room.y + 0.5 + Math.random() * Math.max(0.1, room.h - 1)) * ts;
        if (this.map.isPlayablePosition(mx, my, 10, allCabinets)) {
          this.medkits.push(new Medkit(new Vector2(mx, my)));
          break;
        }
      }
    }

    // Spawn enemies at random positions inside facility rooms, avoiding the spawn room,
    // cabinets, and any void outside the unbreakable outer walls.
    const enemyCount = Math.min(20, 12 + (this.floor - 1) * 2);
    const enemyRadius = 10;
    const spawnMargin = enemyRadius + 4;

    for (let i = 0; i < enemyCount; i++) {
      let ex = 0;
      let ey = 0;
      let placed = false;

      for (let attempts = 0; attempts < 100; attempts++) {
        const room = spawnRooms[Math.floor(Math.random() * spawnRooms.length)];
        const roomMinX = room.x * ts + spawnMargin;
        const roomMaxX = (room.x + room.w) * ts - spawnMargin;
        const roomMinY = room.y * ts + spawnMargin;
        const roomMaxY = (room.y + room.h) * ts - spawnMargin;

        if (roomMaxX <= roomMinX || roomMaxY <= roomMinY) continue;

        ex = roomMinX + Math.random() * (roomMaxX - roomMinX);
        ey = roomMinY + Math.random() * (roomMaxY - roomMinY);

        if (this.map.isPlayablePosition(ex, ey, enemyRadius, allCabinets)) {
          const overlapsEnemy = this.enemies.some(e => e.pos.distSq(new Vector2(ex, ey)) < (enemyRadius * 2.2) ** 2);
          if (!overlapsEnemy) {
            placed = true;
            break;
          }
        }
      }

      if (placed) {
        const weaponId: WeaponId = Math.random() < 0.35 ? 'pistol' : 'assault_rifle';
        this.enemies.push(
          new Enemy(
            ex,
            ey,
            () => {
              this.timesSpotted++;
              this.emitStats();
            },
            weaponId
          )
        );
      }
    }

    if (
      this.enemies.length >= 3 &&
      !this.enemies.some((e) => e.equippedWeaponId === 'pistol')
    ) {
      const idx = Math.floor(Math.random() * this.enemies.length);
      const target = this.enemies[idx];
      this.enemies[idx] = new Enemy(
        target.pos.x,
        target.pos.y,
        () => {
          this.timesSpotted++;
          this.emitStats();
        },
        'pistol'
      );
    }

    this.setupEvents();
    this.emitStats();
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
      isPlayerNearby: false,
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

  resize(width: number, height: number) {
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    const pointer = this.inputManager.screenMousePos;
    if (pointer && (pointer.x >= width || pointer.y >= height)) {
      this.inputManager.screenMousePos = null;
    }
    this.snapCameraToPlayer();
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
      enemiesTotal: this.enemies.length,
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
      this.bankedCash += this.player.money;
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

    const unbindReload = eventBus.on('weapon:reloadRequested', () => {
      if (this.runStatus !== 'playing' || this.player.isDead) return;
      this.triggerReload();
    });

    const unbindWeaponSwitch = eventBus.on('weapon:switched', ({ activeWeapon }) => {
      if (this.runStatus !== 'playing' || this.player.isDead) return;
      this.player.switchWeapon(activeWeapon);
    });

    const unbindDevMode = eventBus.on('game:toggleDevMode', () => {
      this.devMode = !this.devMode;
      eventBus.emit('game:devModeToggled', { devMode: this.devMode });
    });

    const unbindFootstep = eventBus.on('player:footstep', ({ pos }) => {
      this.alertEnemies(pos, 65, 0.08);
    });

    const unbindSound = eventBus.on('sound:played', ({ pos, loudness, type, delay }) => {
      this.soundIndicator.spawn(pos, loudness, type, delay ?? 0);
    });

    const unbindDamaged = eventBus.on('player:damaged', ({ sourcePos }) => {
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
      const pickup = this.pendingPickup;
      if (pickup && pickup.kind !== 'ammo' && pickup.item.isBeingPickedUp) {
        pickup.item.isBeingPickedUp = false;
        pickup.item.pos = this.player.pos.clone();
      }
      this.pendingPickup = null;
      this.deathDelayTimer = 0.65;
      this.cameraShake = Math.max(this.cameraShake, 6);
    });

    this.unbindListeners.push(
      unbindInteract,
      unbindReload,
      unbindWeaponSwitch,
      unbindDevMode,
      unbindFootstep,
      unbindSound,
      unbindDamaged,
      unbindDied
    );
  }

  private canFinishReach(pos: Vector2, handleId?: string) {
    return this.player.pos.distSq(pos) <= (this.player.radius + 24) ** 2 &&
      canReach(this.player.pos, pos, this.walls, this.largeCabinets, handleId);
  }

  private updateDoorReach(dt: number) {
    const { player, map } = this;
    const anim = player.doorAnim;
    if (!anim) return;
    const { doorId, opening, phase } = anim;
    const active = phase === 'push' || (phase === 'toHandle' && opening === map.isDoorClosed(doorId));
    const leaf = active ? map.getRotatedDoorSegment(doorId) : null;
    const handle = leaf && getDoorHandlePos(leaf);
    const reachable = handle && this.canFinishReach(handle, doorId);
    const approach = reachable && phase === 'toHandle' ? getDoorApproachPos(leaf, player.pos) : null;
    const touched = player.updateDoorAnimation(dt, reachable ? handle : null, approach);
    if (touched && handle) {
      map.interactDoorById(doorId, player.pos.x, player.pos.y);
      this.alertEnemies(handle, 95, 0.14);
    }
  }

  private updatePickup(dt: number) {
    const { player, pendingPickup: pickup } = this;
    if (pickup && player.pickupAnim?.phase === 'toItem') {
      if (!this.canFinishReach(pickup.item.pos)) {
        player.pickupAnim = null;
        this.pendingPickup = null;
        return;
      }
      player.pickupAnim.itemWorldPos = pickup.item.pos.clone();
    }

    const { itemReached, bodyReached } = player.updatePickupAnimation(dt);
    if (!pickup) return;

    if (pickup.kind === 'ammo') {
      if (!itemReached) return;
      const gun = pickup.item;
      player.pickupDroppedWeapon(gun.weapon.config.id === 'pistol' ? 'pistol' : 'assault_rifle', gun.ammoAmount);
      this.spawnFloatingText(gun.pos, `+${gun.ammoAmount} ${gun.ammoType.toUpperCase()}`, '#f5f5f5');
      this.gunDrops = this.gunDrops.filter(item => item !== gun);
      this.pendingPickup = null;
      soundSystem.playMagDrop(gun.pos, player.pos, 0.35, false);
      return;
    }

    const item = pickup.item;
    if (itemReached) {
      item.isBeingPickedUp = true;
      item.parentCabinet = null;
    }
    if (!bodyReached) {
      if (item.isBeingPickedUp) item.pos = player.getPickupHandWorldPos() ?? player.pos.clone();
      return;
    }

    this.pendingPickup = null;
    if (pickup.kind === 'cash') {
      const value = pickup.item.getValue();
      player.money += value;
      this.cashes = this.cashes.filter(cash => cash !== item);
      soundSystem.playCashPickup();
      eventBus.emit('player:moneyChanged', { money: player.money });
      this.emitStats();
      this.spawnFloatingText(player.pos.add(new Vector2(0, -14)), `+${value}`, '#8de086');
    } else {
      const healAmount = Math.min(pickup.item.healAmount, player.maxHealth - player.health);
      this.medkits = this.medkits.filter(medkit => medkit !== item);
      if (player.heal(healAmount)) {
        soundSystem.playMedkitPickup();
        this.spawnFloatingText(player.pos.add(new Vector2(0, -14)), `+${healAmount} HP`, '#ff8a8a');
      }
    }
  }

  tryInteract(): boolean {
    if (this.runStatus !== 'playing' || this.player.isDead) return false;
    if (this.player.isOpeningDoor() || this.player.isPickingUp()) return false;

    type Candidate = { dist: number; run: () => boolean };
    const candidates: Candidate[] = [];

    if (this.isPlayerAtExtraction()) {
      candidates.push({
        dist: this.extractionZone.center.dist(this.player.pos),
        run: () => {
          this.finishRun('extracted');
          return true;
        },
      });
    }

    const nearestDoor = this.map.findReachableDoor(this.player, this.walls, this.largeCabinets);
    if (nearestDoor) {
      candidates.push({ dist: Math.sqrt(nearestDoor.distSq), run: () => this.tryDoorInteract() });
    }

    for (const gun of this.gunDrops) {
      if (!gun.isPlayerNearby) continue;
      candidates.push({
        dist: gun.pos.dist(this.player.pos),
        run: () => {
          if (!this.player.startPickupAnimation(gun.pos)) return false;
          this.pendingPickup = { kind: 'ammo', item: gun };
          return true;
        },
      });
    }

    for (const cash of this.cashes) {
      if (!cash.isPlayerNearby) continue;
      candidates.push({
        dist: cash.pos.dist(this.player.pos),
        run: () => {
          if (!this.player.startPickupAnimation(cash.pos)) return false;
          this.pendingPickup = { kind: 'cash', item: cash };
          return true;
        },
      });
    }

    for (const medkit of this.medkits) {
      if (!medkit.isPlayerNearby) continue;
      candidates.push({
        dist: medkit.pos.dist(this.player.pos),
        run: () => {
          if (this.player.health >= this.player.maxHealth) {
            this.spawnFloatingText(medkit.pos, 'FULL HP', '#cfd8dc');
            return false;
          }
          if (!this.player.startPickupAnimation(medkit.pos)) return false;
          this.pendingPickup = { kind: 'heal', item: medkit };
          return true;
        },
      });
    }

    candidates.sort((a, b) => a.dist - b.dist);
    for (const candidate of candidates) {
      if (candidate.run()) return true;
    }
    return false;
  }

  tryDoorInteract(): boolean {
    if (this.player.isOpeningDoor() || this.player.isPickingUp()) return false;

    const nearest = this.map.findReachableDoor(this.player, this.walls, this.largeCabinets);
    if (!nearest) return false;
    return this.player.startDoorAnimation(
      nearest.doorId, this.map.isDoorClosed(nearest.doorId),
      getDoorApproachPos(nearest.seg, this.player.pos), getDoorHandlePos(nearest.seg)
    );
  }

  tryPickupNearby() {
    this.tryInteract();
  }

  start() {
    if (this.runStatus !== 'playing') return;
    soundSystem.resume();
    const generation = ++this.startGeneration;
    void this.weaponsReady.then(() => {
      if (generation !== this.startGeneration) return;
      this.inputManager.init(this.canvas, this.player.activeWeaponSlot);
      this.gameLoop.start();
    });
  }

  private stopSimulation() {
    // Invalidate a pending start even if the weapon sprites are still loading.
    this.startGeneration++;
    this.gameLoop.stop();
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
    const wasEmpty = this.player.ammo === 0;
    if (this.player.reload()) this.spawnMagazineDrop(this.player, wasEmpty);
  }

  private enemyTriggerReload(enemy: Enemy) {
    const wasEmpty = enemy.ammo === 0;
    if (enemy.startReload()) this.spawnMagazineDrop(enemy, wasEmpty);
  }

  private spawnMagazineDrop(owner: Player | Enemy, wasEmpty: boolean) {
    const { config } = weaponRegistry.get(owner.equippedWeaponId);
    const { pos, playerAngle, adsProgress, gunAngle, gunPose } = owner;
    const pivot = gunPivotWorld(pos, playerAngle, adsProgress, getWeaponGrip(config));
    const along = barrelOffset(gunPose, config.render.gunLength * 0.4);
    const origin = gunLocalToWorld(pivot, gunAngle, along, 0);
    const variant = owner.equippedWeaponId === 'pistol' ? 'pistol' : 'rifle';
    const isRight = Math.random() > 0.5;
    const dropAngle = gunAngle + (isRight ? Math.PI / 2 : -Math.PI / 2);
    const dropSpeed = 80 + Math.random() * 40;
    const dropVel = new Vector2(Math.cos(dropAngle), Math.sin(dropAngle)).mul(dropSpeed);

    const dropImage = wasEmpty ? this.rifleMagazineImage : this.rifleLoadedMagazineImage;
    this.magazines.push(
      new MagazineDrop(origin, dropVel, dropImage, variant, !wasEmpty)
    );
    const maxMagazines = 40;
    if (this.magazines.length > maxMagazines) {
      this.magazines.splice(0, this.magazines.length - maxMagazines);
    }

    soundSystem.playMagDrop(origin, this.player.pos, 0.4, owner !== this.player);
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
    const obstacles = this.getEnvironmentSegments();
    enemy.gunPose = fitBarrel(gunRoot, bulletDir, gunLength, obstacles, enemy.recoil);
    const { muzzle, impact, target, wall } = traceShot(
      gunRoot, bulletDir, barrelOffset(enemy.gunPose, gunLength), obstacles, [this.player]
    );

    enemy.ammo--;
    enemy.lastShotTime = time;
    enemy.recoil = 3;
    enemy.muzzleFlashPos = muzzle;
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
    const obstacles = this.getEnvironmentSegments();
    if (this.player.shoot(time, this.getAccuracyAngle(), obstacles)) {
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
      const bulletDir = new Vector2(Math.cos(gunAngle), Math.sin(gunAngle));
      const { muzzle, impact, target: hitEnemy, wall } = traceShot(
        gunPivot, bulletDir, barrelOffset(this.player.gunPose, gunLength), obstacles, this.enemies
      );
      this.muzzleFlashPos = muzzle;
      this.alertEnemiesToGunshot(this.player.pos, stats.alertRadius);

      const ejectCasing = () => {
        const casingEjectAngle = gunAngle + Math.PI / 2 + (Math.random() - 0.5) * 0.5;
        const casingSpeed = 300 + Math.random() * 150;
        const casingVel = new Vector2(Math.cos(casingEjectAngle), Math.sin(casingEjectAngle)).mul(casingSpeed);
        const along = barrelOffset(this.player.gunPose, gunLength * 0.3);
        const casingOrigin = gunLocalToWorld(gunPivot, gunAngle, along, 0);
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

    this.player.update(
      dt,
      this.inputManager.input,
      this.inputManager.mousePos,
      this.walls,
      this.getAccuracyAngle(),
      this.map
    );

    this.simulationTime += dt;
    const time = this.simulationTime;

    const holdingAuto = this.inputManager.input.isMouseDown &&
      weaponRegistry.get(this.player.equippedWeaponId).config.stats.fireMode === 'auto';
    if (!this.player.isDead && (firePress || holdingAuto)) this.tryShoot(time);

    const allCabinets = [...this.smallCabinets, ...this.largeCabinets];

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

      if (enemy.isDead && !enemy.hasDroppedGun) {
        enemy.hasDroppedGun = true;
        this.spawnBloodAround(enemy.pos, enemy.radius, 1.4);
        this.gunDrops.push(new GunDrop(enemy.pos.clone(), weaponRegistry.get(enemy.equippedWeaponId)));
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
    resolveWallContacts(this.player, this.walls, this.map);
    for (const enemy of this.enemies) {
      if (enemy.isDead) continue;
      this.resolveCircleCabinetCollision(enemy.pos, enemy.radius, allCabinets);
      resolveWallContacts(enemy, this.walls, this.map);
    }

    separateBodies([...this.enemies, this.player], this.walls, allCabinets);

    // Movement, shots and pushed furniture can all change muzzle clearance this tick.
    const cover = this.getEnvironmentSegments();
    this.player.fitWeapon(cover, this.visualRecoil * 5);
    for (const enemy of this.enemies) {
      if (enemy.isDead || enemy.awarenessState === 'idle') continue;
      const { config } = weaponRegistry.get(enemy.equippedWeaponId);
      const pivot = gunPivotWorld(enemy.pos, enemy.playerAngle, enemy.adsProgress, getWeaponGrip(config));
      const direction = new Vector2(Math.cos(enemy.gunAngle), Math.sin(enemy.gunAngle));
      enemy.gunPose = fitBarrel(pivot, direction, config.render.gunLength, cover, enemy.recoil);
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

    for (const gun of this.gunDrops) {
      gun.update(this.player, this.walls, this.largeCabinets);
    }

    for (const cash of this.cashes) {
      cash.update(dt, this.player, this.walls, this.largeCabinets);
    }

    for (const medkit of this.medkits) {
      medkit.update(this.player, this.walls, this.largeCabinets);
    }

    this.updateDoorReach(dt);
    this.updatePickup(dt);
    this.extractionZone.isPlayerNearby = this.isPlayerAtExtraction();

    this.map.updateDoorTooltips(this.player, this.walls, this.largeCabinets);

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
    const shakeX = this.cameraShake > 0.05 ? (Math.random() - 0.5) * 2 * this.cameraShake : 0;
    const shakeY = this.cameraShake > 0.05 ? (Math.random() - 0.5) * 2 * this.cameraShake : 0;
    this.renderSystem.render(
      {
        player: this.player,
        enemies: this.enemies,
        bullets: this.bullets,
        debrisList: this.debrisList,
        casings: this.casings,
        magazines: this.magazines,
        gunDrops: this.gunDrops,
        medkits: this.medkits,
        bloodSplatters: this.bloodSplatters,
        smallCabinets: this.smallCabinets,
        largeCabinets: this.largeCabinets,
        cashes: this.cashes,
        walls: this.walls,
        doorTooltipPositions: this.map.doorTooltipPositions,
        doorProximityPositions: this.map.doorProximityPositions,
        extractionZone: this.extractionZone,
        floatingTexts: this.floatingTexts,
        cameraPos: new Vector2(this.cameraPos.x + shakeX, this.cameraPos.y + shakeY),
        cameraZoom: this.cameraZoom,
        muzzleFlashTimer: this.muzzleFlashTimer,
        muzzleFlashPos: this.muzzleFlashPos,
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
        screenMousePos: this.inputManager.screenMousePos ?? new Vector2(this.canvas.width / 2, this.canvas.height / 2),
        simTime: this.simulationTime,
      },
      alpha
    );
  }
}
