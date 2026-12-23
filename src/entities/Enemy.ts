import { Vector2 } from '../engine/Vector2';

import type { LineSegment } from '../engine/Raycaster';

import type { LargeCabinet } from './LargeCabinet';

import type { Player } from './Player';

import {
  canEnemySeePlayer,
  hasLineOfSightToPoint,
  isPointInFOVOf,
  VISION_FOV_HALF_ANGLE_DEG,
} from './Cash';

import { soundSystem } from '../engine/SoundSystem';
import type { Map as GameMap } from '../engine/Map';
import { Pathfinder } from '../engine/Pathfinder';
import type { CabinetObstacle } from '../engine/Pathfinder';
import pistolConfig from '../assets/3d-models/pistol/pistol.json';
import type { WeaponId } from '../assets/3d-models/types';



export type AwarenessState = 'idle' | 'investigating' | 'engaged';



export class Enemy {

  pos: Vector2;

  dir: Vector2;

  radius: number = 10;



  // Half of the player's ADS speed (player ADS speed = 75 * 0.5 = 37.5).

  static readonly FOOTSTEP_INTERVAL = 0.42;

  static readonly WALK_SPEED = 75 * 0.5 * 0.5;

  static readonly CHASE_SPEED_MULT = 1.2;

  static readonly ADS_WALK_SPEED_MULT = 0.5;

  static readonly SUSPICION_DECAY = 0.25;

  /** Seconds out of line-of-sight before dropping from combat to investigating (?). */
  static readonly INVESTIGATE_AFTER_LOS_TIME = 1.5;

  /** How quickly visual contact fills the suspicion meter to full combat awareness. */
  static readonly VISUAL_SUSPICION_BUILD_RATE = 0.45;

  /** Suspicion added when an enemy hears a gunshot (per bullet). */
  static readonly GUNSHOT_SUSPICION_BUMP = 0.5;

  /** Seconds after hearing a gunshot where suspicion won't decay. */
  static readonly GUNSHOT_ALERT_GRACE = 3.0;

  /** How long the ? / ! indicator stays visible after an awareness state change. */
  static readonly STATUS_INDICATOR_DURATION = 2.0;

  static readonly COMBAT_MIN_RANGE = 70;
  static readonly COMBAT_CLOSE_RANGE = 100;
  static readonly COMBAT_MEDIUM_MAX = 280;
  static readonly COMBAT_LONG_MAX = 450;

  playerAngle: number = 0;

  gunAngle: number = 0;

  baseGunAngle: number = 0;

  gunPushBack: number = 0;

  adsProgress: number = 0;

  muzzleFlashTimer: number = 0;



  playerTurnSpeed: number = Math.PI * 1.2;

  gunTurnSpeed: number = Math.PI * 2.5;

  pushingCabinetSpeedMult: number = 1.0;



  health: number = 50;

  maxHealth: number = 50;

  isDead: boolean = false;

  hasDroppedGun: boolean = false;

  knockbackVel: Vector2 = new Vector2(0, 0);



  lastSeenPos: Vector2 | null = null;

  lastSeenAngle: number = 0;



  awarenessState: AwarenessState = 'idle';

  suspicionMeter: number = 0;

  engagementMeter: number = 0;

  investigateTarget: Vector2 | null = null;

  private losLostTimer: number = 0;

  private statusIndicatorTimer: number = 0;

  private gunshotAlertTimer: number = 0;

  lastShotTime = -Infinity;

  equippedWeaponId: WeaponId;
  ammo: number = 30;
  maxAmmo: number = 30;
  reserveAmmo: number = 120;
  isReloading: boolean = false;
  reloadTimer: number = 0;
  reloadDuration: number = 2.0;
  fireRate: number = 0.1;

  isCombatMoving: boolean = false;

  private random: () => number;
  private wanderAngle: number;

  private wanderTimer: number = 0;

  private isIdle: boolean = false;

  private footstepTimer: number = 0;

  private combatStrafeDir: number;
  private combatStrafeTimer: number = 0;

  private path: Vector2[] = [];
  private pathTimer: number = 0;
  private lastPathGoal: Vector2 | null = null;
  private stuckTimer: number = 0;
  private lastStuckPos: Vector2;
  private doorOpenCooldown: number = 0;
  private isSearching: boolean = false;
  private searchTimer: number = 0;
  private searchLookDir: number;
  private onEngaged?: () => void;

  constructor(
    x: number,
    y: number,
    onEngaged?: () => void,
    equippedWeaponId: WeaponId = 'assault_rifle',
    random = Math.random
  ) {
    this.random = random;
    this.wanderAngle = random() * Math.PI * 2;
    this.combatStrafeDir = random() < 0.5 ? 1 : -1;
    this.searchLookDir = random() < 0.5 ? 1 : -1;

    this.pos = new Vector2(x, y);

    this.lastStuckPos = this.pos.clone();

    this.onEngaged = onEngaged;

    this.equippedWeaponId = equippedWeaponId;

    if (equippedWeaponId === 'pistol') {
      this.ammo = pistolConfig.stats.magSize;
      this.maxAmmo = pistolConfig.stats.magSize;
      this.reserveAmmo = pistolConfig.stats.reserve;
      this.fireRate = pistolConfig.stats.fireRate;
      this.reloadDuration = pistolConfig.stats.reloadDuration;
    }

    this.dir = new Vector2(Math.cos(this.wanderAngle), Math.sin(this.wanderAngle));

    this.playerAngle = this.wanderAngle;

  }



  private moveTowardsAngle(current: number, target: number, maxDelta: number): number {

    let diff = target - current;

    while (diff < -Math.PI) diff += Math.PI * 2;

    while (diff > Math.PI) diff -= Math.PI * 2;

    if (Math.abs(diff) <= maxDelta) return target;

    return current + Math.sign(diff) * maxDelta;

  }



  private pickNewWanderState() {

    this.isIdle = this.random() < 0.3;



    if (this.isIdle) {

      this.wanderTimer = 1.0 + this.random() * 3.0;

    } else {

      this.wanderAngle = this.random() * Math.PI * 2;

      this.wanderTimer = 1.5 + this.random() * 2.5;

    }

  }



  private setAwarenessState(state: AwarenessState) {

    if (this.awarenessState !== state) {

      const prevState = this.awarenessState;

      this.awarenessState = state;

      if (state === 'engaged') {

        this.statusIndicatorTimer = Enemy.STATUS_INDICATOR_DURATION;

        this.isSearching = false;

        if (prevState !== 'engaged') {

          this.onEngaged?.();

        }

      }

      if (state === 'idle') {

        this.path = [];

        this.lastPathGoal = null;

        this.isSearching = false;

      }

    }

  }



  alertTo(pos: Vector2, meterBump: number) {

    if (this.isDead) return;



    if (this.awarenessState === 'idle') {

      this.setAwarenessState('investigating');

    }

    this.investigateTarget = pos.clone();

    this.isSearching = false;

    this.suspicionMeter = Math.min(1, this.suspicionMeter + meterBump);



    if (this.suspicionMeter >= 1) {

      this.setAwarenessState('engaged');

      this.engagementMeter = 1;

    }

  }



  alertToGunshot(pos: Vector2, bump: number = Enemy.GUNSHOT_SUSPICION_BUMP) {

    if (this.isDead) return;

    this.investigateTarget = pos.clone();

    this.isSearching = false;

    if (this.awarenessState === 'idle') {

      this.setAwarenessState('investigating');

    }

    this.suspicionMeter = Math.min(1, this.suspicionMeter + bump);

    this.gunshotAlertTimer = Enemy.GUNSHOT_ALERT_GRACE;

    if (this.suspicionMeter >= 1) {

      this.setAwarenessState('engaged');

      this.engagementMeter = 1;

    }

  }



  takeDamage(amount: number, knockbackDir: Vector2, knockbackForce: number = 60) {

    if (this.isDead) return;



    this.health = Math.max(0, this.health - amount);

    this.knockbackVel = this.knockbackVel.add(knockbackDir.mul(knockbackForce));



    this.setAwarenessState('engaged');

    this.suspicionMeter = 1;

    this.engagementMeter = 1;



    if (this.health <= 0) {

      this.isDead = true;

    }

  }



  startReload(): boolean {

    if (this.isReloading || this.ammo === this.maxAmmo || this.reserveAmmo <= 0) return false;

    this.isReloading = true;

    this.reloadTimer = this.reloadDuration;

    return true;

  }



  private updateReload(dt: number) {

    if (!this.isReloading) return;

    this.reloadTimer -= dt;

    if (this.reloadTimer <= 0) {

      const needed = this.maxAmmo - this.ammo;

      const amountToReload = Math.min(needed, this.reserveAmmo);

      this.ammo += amountToReload;

      this.reserveAmmo -= amountToReload;

      this.isReloading = false;

    }

  }



  private resolveWallCollisions(walls: LineSegment[], map?: GameMap): boolean {

    let hitWall = false;

    for (const wall of walls) {

      const ab = wall.p2.sub(wall.p1);

      const abMagSq = ab.magSq();

      if (abMagSq === 0) continue;

      const p_a = this.pos.sub(wall.p1);

      let t = p_a.dot(ab) / abMagSq;

      t = Math.max(0, Math.min(1, t));

      const closestPoint = wall.p1.add(ab.mul(t));



      const distSq = this.pos.distSq(closestPoint);

      if (distSq < this.radius * this.radius && distSq > 0) {

        const dist = Math.sqrt(distSq);

        const pushDist = this.radius - dist;

        const pushDir = this.pos.sub(closestPoint).normalize();

        this.pos = this.pos.add(pushDir.mul(pushDist));

        if (map && wall.isDoor && wall.id) {

          map.pushDoor(wall.id, pushDir, pushDist, closestPoint);

        }

        hitWall = true;

      }

    }

    return hitWall;

  }



  private updateAwareness(

    dt: number,

    player: Player,

    canSee: boolean,

    hasLosToPlayer: boolean

  ) {

    if (canSee) {

      this.losLostTimer = 0;

      this.isSearching = false;

      this.investigateTarget = player.pos.clone();

      this.suspicionMeter = Math.min(

        1,

        this.suspicionMeter + Enemy.VISUAL_SUSPICION_BUILD_RATE * dt

      );

      if (this.suspicionMeter > 0 && this.awarenessState === 'idle') {

        this.setAwarenessState('investigating');

      }

      if (this.suspicionMeter >= 1) {

        this.setAwarenessState('engaged');

        this.engagementMeter = 1;

      }

    } else if (this.awarenessState === 'engaged') {

      this.losLostTimer += dt;

      if (this.losLostTimer >= Enemy.INVESTIGATE_AFTER_LOS_TIME) {

        this.setAwarenessState('investigating');

        this.suspicionMeter = Math.min(this.suspicionMeter, 0.85);

        this.losLostTimer = 0;

      }

    } else if (this.awarenessState === 'investigating') {

      const pursuingPlayer =
        hasLosToPlayer &&
        this.investigateTarget !== null &&
        this.investigateTarget.dist(player.pos) < 50;

      if (!pursuingPlayer && this.gunshotAlertTimer <= 0) {

        this.suspicionMeter = Math.max(0, this.suspicionMeter - Enemy.SUSPICION_DECAY * dt);

        if (this.suspicionMeter <= 0) {

          this.setAwarenessState('idle');

          this.investigateTarget = null;

        }

      }

    }

  }



  private updateCombat(

    dt: number,

    player: Player,

    canSee: boolean,

    time: number,

    tryShoot: () => void

  ) {

    const adsSpeed = 1 / 0.075;



    if (this.awarenessState === 'engaged') {

      const targetAngle = Math.atan2(player.pos.y - this.pos.y, player.pos.x - this.pos.x);

      this.playerAngle = this.moveTowardsAngle(this.playerAngle, targetAngle, this.playerTurnSpeed * dt);

      this.dir = new Vector2(Math.cos(this.playerAngle), Math.sin(this.playerAngle));



      if (canSee) {

        const dist = player.pos.sub(this.pos).mag();

        let adsTarget = 0;

        if (dist < Enemy.COMBAT_CLOSE_RANGE) {

          adsTarget = 0;

        } else if (dist <= Enemy.COMBAT_MEDIUM_MAX) {

          adsTarget = this.isCombatMoving ? 0 : 1;

        } else {

          adsTarget = 1;

        }



        if (this.adsProgress < adsTarget) {

          this.adsProgress = Math.min(adsTarget, this.adsProgress + adsSpeed * dt);

        } else if (this.adsProgress > adsTarget) {

          this.adsProgress = Math.max(adsTarget, this.adsProgress - adsSpeed * dt);

        }



        this.baseGunAngle = targetAngle;

        this.gunAngle = this.moveTowardsAngle(this.gunAngle, targetAngle, this.gunTurnSpeed * dt);



        const canHipFire = this.adsProgress < 0.35;

        const canAdsFire = this.adsProgress > 0.65;

        if ((canHipFire || canAdsFire) && !this.isReloading) {

          tryShoot();

        }

      } else {

        this.adsProgress = Math.max(0, this.adsProgress - adsSpeed * dt);

      }

    } else if (this.awarenessState === 'investigating' && this.investigateTarget) {

      if (this.isSearching) {

        const sweepAngle = this.playerAngle + this.searchLookDir * this.playerTurnSpeed * 0.45 * dt;

        this.playerAngle = sweepAngle;

        this.dir = new Vector2(Math.cos(this.playerAngle), Math.sin(this.playerAngle));

        this.baseGunAngle = this.playerAngle;

        this.gunAngle = this.moveTowardsAngle(this.gunAngle, this.playerAngle, this.gunTurnSpeed * dt);

      } else {

        const lookTarget = this.path.length > 0 ? this.path[0] : this.investigateTarget;

        const targetAngle = Math.atan2(

          lookTarget.y - this.pos.y,

          lookTarget.x - this.pos.x

        );

        this.playerAngle = this.moveTowardsAngle(this.playerAngle, targetAngle, this.playerTurnSpeed * dt);

        this.dir = new Vector2(Math.cos(this.playerAngle), Math.sin(this.playerAngle));

        this.baseGunAngle = targetAngle;

        this.gunAngle = this.moveTowardsAngle(this.gunAngle, targetAngle, this.gunTurnSpeed * dt);

      }

      if (this.adsProgress < 1) {

        this.adsProgress = Math.min(1, this.adsProgress + adsSpeed * dt);

      }

    } else {

      this.adsProgress = Math.max(0, this.adsProgress - adsSpeed * dt);

      this.gunPushBack = Math.max(0, this.gunPushBack - 30 * dt);

    }



    if (time - this.lastShotTime < 0.1) {

      this.gunPushBack = Math.min(3, this.gunPushBack + 60 * dt);

    } else {

      this.gunPushBack = Math.max(0, this.gunPushBack - 30 * dt);

    }

  }



  private followTargetWithPath(
    dt: number,
    target: Vector2,
    speed: number,
    walls: LineSegment[],
    map?: GameMap,
    cabinets: CabinetObstacle[] = []
  ): boolean {
    const distToGoal = target.dist(this.pos);
    if (distToGoal <= 10) {
      this.path = [];
      return false;
    }

    let moveDir = target.sub(this.pos).mul(1 / distToGoal);

    if (map) {
      this.pathTimer -= dt;
      const goalMoved = !this.lastPathGoal || this.lastPathGoal.dist(target) > map.tileSize * 0.75;
      if (this.path.length === 0 || this.pathTimer <= 0 || goalMoved) {
        this.path = Pathfinder.findPath(this.pos, target, map, walls, cabinets);
        this.lastPathGoal = target.clone();
        this.pathTimer = 0.45 + this.random() * 0.2;
      }

      while (this.path.length > 0 && this.path[0].dist(this.pos) < 10) {
        this.path.shift();
      }

      if (this.path.length > 0) {
        const toWp = this.path[0].sub(this.pos);
        const wpDist = toWp.mag();
        if (wpDist > 0.001) {
          moveDir = toWp.mul(1 / wpDist);
        }
      }

      if (this.doorOpenCooldown <= 0) {
        const doorId = Pathfinder.findBlockingClosedDoor(this.pos, moveDir, 26, walls, map);
        if (doorId) {
          map.interactDoorById(doorId, this.pos.x, this.pos.y);
          this.doorOpenCooldown = 0.65;
        }
      }
    }

    this.pos = this.pos.add(moveDir.mul(speed * dt));
    this.pushingCabinetSpeedMult = 1.0;
    this.resolveWallCollisions(walls, map);

    // Stuck watchdog forces a fresh path if geometry blocks progress
    this.stuckTimer += dt;
    if (this.stuckTimer >= 0.6) {
      if (this.pos.dist(this.lastStuckPos) < 3) {
        this.path = [];
        this.pathTimer = 0;
        if (map && this.doorOpenCooldown <= 0) {
          const nearest = map.findNearestDoor(this.pos.x, this.pos.y, 26);
          if (nearest && map.isDoorClosed(nearest.doorId)) {
            map.interactDoorById(nearest.doorId, this.pos.x, this.pos.y);
            this.doorOpenCooldown = 0.65;
          }
        }
      }
      this.lastStuckPos = this.pos.clone();
      this.stuckTimer = 0;
    }

    return true;
  }

  private updateMovement(
    dt: number,
    walls: LineSegment[],
    player: Player,
    canSeePlayer: boolean,
    map?: GameMap,
    cabinets: CabinetObstacle[] = []
  ) {

    const startPos = this.pos;

    let currentSpeed = 0;

    let moved = false;



    if (this.awarenessState === 'idle') {

      this.wanderTimer -= dt;

      if (this.wanderTimer <= 0) {

        this.pickNewWanderState();

      }



      if (!this.isIdle) {

        const moveDir = new Vector2(Math.cos(this.wanderAngle), Math.sin(this.wanderAngle));

        currentSpeed = Enemy.WALK_SPEED * this.pushingCabinetSpeedMult;

        if (map && this.doorOpenCooldown <= 0) {

          const doorId = Pathfinder.findBlockingClosedDoor(this.pos, moveDir, 22, walls, map);

          if (doorId) {

            map.interactDoorById(doorId, this.pos.x, this.pos.y);

            this.doorOpenCooldown = 0.8;

          }

        }

        this.pos = this.pos.add(moveDir.mul(currentSpeed * dt));

        this.pushingCabinetSpeedMult = 1.0;



        if (this.resolveWallCollisions(walls, map)) {

          this.pickNewWanderState();

        }



        const targetAngle = Math.atan2(moveDir.y, moveDir.x);

        this.playerAngle = this.moveTowardsAngle(this.playerAngle, targetAngle, this.playerTurnSpeed * dt);

        this.dir = new Vector2(Math.cos(this.playerAngle), Math.sin(this.playerAngle));

        moved = true;

      }

    } else if (this.awarenessState === 'investigating' && this.investigateTarget) {

      const dist = this.investigateTarget.dist(this.pos);

      if (dist > 12 && !this.isSearching) {

        currentSpeed = Enemy.WALK_SPEED * Enemy.ADS_WALK_SPEED_MULT * this.pushingCabinetSpeedMult;

        moved = this.followTargetWithPath(dt, this.investigateTarget, currentSpeed, walls, map, cabinets);

      } else {

        this.isSearching = true;

        this.searchTimer -= dt;

        if (this.searchTimer <= 0) {

          this.searchLookDir *= -1;

          this.searchTimer = 0.8 + this.random() * 0.7;

        }

      }

    } else if (this.awarenessState === 'engaged') {

      if (!canSeePlayer && this.investigateTarget) {

        currentSpeed = Enemy.WALK_SPEED * Enemy.CHASE_SPEED_MULT * this.pushingCabinetSpeedMult;

        moved = this.followTargetWithPath(dt, this.investigateTarget, currentSpeed, walls, map, cabinets);

        if (!moved) {

          this.losLostTimer += dt * 0.5;

        }

      } else if (canSeePlayer) {

        this.path = [];

        const toPlayer = player.pos.sub(this.pos);

        const dist = toPlayer.mag();

        if (dist > 0) {

          const toPlayerNorm = toPlayer.mul(1 / dist);

          if (dist < Enemy.COMBAT_MIN_RANGE) {

            const moveDir = toPlayerNorm.mul(-1);

            currentSpeed = Enemy.WALK_SPEED * 0.6 * this.pushingCabinetSpeedMult;

            this.pos = this.pos.add(moveDir.mul(currentSpeed * dt));

            this.pushingCabinetSpeedMult = 1.0;

            this.resolveWallCollisions(walls, map);

            moved = true;

          } else if (dist <= Enemy.COMBAT_MEDIUM_MAX) {

            this.combatStrafeTimer -= dt;

            if (this.combatStrafeTimer <= 0) {

              this.combatStrafeTimer = 1 + this.random();

              if (this.random() < 0.3) {

                this.combatStrafeDir *= -1;

              }

            }

            const moveDir = new Vector2(-toPlayerNorm.y * this.combatStrafeDir, toPlayerNorm.x * this.combatStrafeDir);

            currentSpeed = Enemy.WALK_SPEED * 0.8 * this.pushingCabinetSpeedMult;

            this.pos = this.pos.add(moveDir.mul(currentSpeed * dt));

            this.pushingCabinetSpeedMult = 1.0;

            if (this.resolveWallCollisions(walls, map)) {

              this.combatStrafeDir *= -1;

            }

            moved = true;

          } else {

            const moveDir = toPlayerNorm;

            currentSpeed = Enemy.WALK_SPEED * Enemy.CHASE_SPEED_MULT * this.pushingCabinetSpeedMult;

            this.pos = this.pos.add(moveDir.mul(currentSpeed * dt));

            this.pushingCabinetSpeedMult = 1.0;

            this.resolveWallCollisions(walls, map);

            moved = true;

          }

        }

      }

    }



    this.isCombatMoving = this.pos.distSq(startPos) > 0.01;



    if (moved && this.isCombatMoving) {

      this.footstepTimer -= dt;

      if (this.footstepTimer <= 0) {

        soundSystem.playFootstep(this.pos, player.pos, true, 'enemy');

        const stepDistance = Enemy.WALK_SPEED * Enemy.FOOTSTEP_INTERVAL;

        this.footstepTimer = stepDistance / Math.max(currentSpeed, 1);

      }

    } else if (!moved) {

      this.footstepTimer = 0;

    }

  }



  update(

    dt: number,

    walls: LineSegment[],

    player: Player,

    largeCabinets: LargeCabinet[],

    time: number,

    tryShoot: () => void,

    map?: GameMap,

    allCabinets: CabinetObstacle[] = largeCabinets

  ) {

    if (this.knockbackVel.magSq() > 0.01) {

      this.pos = this.pos.add(this.knockbackVel.mul(dt));

      this.knockbackVel = this.knockbackVel.mul(Math.max(0, 1 - 10 * dt));

      this.resolveWallCollisions(walls, map);

    } else {

      this.knockbackVel = new Vector2(0, 0);

    }



    if (this.isDead) return;



    if (this.muzzleFlashTimer > 0) {

      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);

    }



    if (this.statusIndicatorTimer > 0) {

      this.statusIndicatorTimer = Math.max(0, this.statusIndicatorTimer - dt);

    }



    if (this.gunshotAlertTimer > 0) {

      this.gunshotAlertTimer = Math.max(0, this.gunshotAlertTimer - dt);

    }



    if (this.doorOpenCooldown > 0) {

      this.doorOpenCooldown = Math.max(0, this.doorOpenCooldown - dt);

    }



    const eyePos = this.pos.add(this.dir.mul(this.radius * 0.5));

    const hasLosToPlayer = hasLineOfSightToPoint(eyePos, player.pos, walls, largeCabinets);

    let canSeePlayer = canEnemySeePlayer(

      this.pos,

      this.dir,

      this.radius,

      this.playerAngle,

      player.pos,

      walls,

      largeCabinets

    );

    if (
      !canSeePlayer &&
      this.awarenessState === 'investigating' &&
      this.investigateTarget &&
      hasLosToPlayer &&
      this.investigateTarget.dist(player.pos) < 50
    ) {
      const angleToTarget = Math.atan2(
        this.investigateTarget.y - this.pos.y,
        this.investigateTarget.x - this.pos.x
      );
      canSeePlayer = isPointInFOVOf(
        eyePos,
        angleToTarget,
        player.pos,
        VISION_FOV_HALF_ANGLE_DEG,
        walls,
        largeCabinets
      );
    }



    this.updateAwareness(dt, player, canSeePlayer, hasLosToPlayer);

    this.updateReload(dt);

    this.updateMovement(dt, walls, player, canSeePlayer, map, allCabinets);

    this.updateCombat(dt, player, canSeePlayer, time, tryShoot);

  }



  drawAwarenessIndicator(
    ctx: CanvasRenderingContext2D,
    cameraPos: Vector2,
    cameraZoom: number,
    canvasWidth: number,
    canvasHeight: number
  ) {
    if (this.isDead || this.awarenessState === 'idle') return;

    const isEngaged = this.awarenessState === 'engaged';
    const isDimBadge = isEngaged && this.statusIndicatorTimer <= 0;

    const symbol = isEngaged ? '!' : '?';
    const meterFill = Math.max(0, Math.min(1, this.suspicionMeter));
    const fillColor = isEngaged ? '#ff3333' : '#ff8800';

    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    const screenX = (this.pos.x - cameraPos.x) * cameraZoom + cx;
    const screenY = (this.pos.y - cameraPos.y) * cameraZoom + cy;
    const snapX = (Math.round(screenX) - cx) / cameraZoom + cameraPos.x;
    const snapY = (Math.round(screenY) - cy) / cameraZoom + cameraPos.y;

    const screenFontSize = isDimBadge ? 22 : 40;
    const fontSize = screenFontSize / cameraZoom;
    const lineWidth = 1 / cameraZoom;

    ctx.save();
    ctx.translate(snapX, isDimBadge ? snapY - 14 : snapY);
    if (isDimBadge) ctx.globalAlpha = 0.78;
    ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    const metrics = ctx.measureText(symbol);
    const textWidth = metrics.width;
    const ascent = metrics.actualBoundingBoxAscent ?? fontSize * 0.75;
    const descent = metrics.actualBoundingBoxDescent ?? fontSize * 0.25;
    const textHeight = ascent + descent;
    const baselineY = (ascent - descent) / 2;

    const clipHalfW = textWidth / 2 + 1 / cameraZoom;
    const glyphBottom = baselineY + descent;

    if (isEngaged) {
      ctx.fillStyle = fillColor;
      ctx.fillText(symbol, 0, baselineY);
    } else if (meterFill > 0) {
      const fillTop = glyphBottom - textHeight * meterFill;
      ctx.save();
      ctx.beginPath();
      ctx.rect(-clipHalfW, fillTop, clipHalfW * 2, textHeight * meterFill);
      ctx.clip();
      ctx.fillStyle = fillColor;
      ctx.fillText(symbol, 0, baselineY);
      ctx.restore();
    }

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.strokeText(symbol, 0, baselineY);

    ctx.restore();
  }
}
