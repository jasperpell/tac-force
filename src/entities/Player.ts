import { Vector2 } from '../engine/Vector2';
import { soundSystem } from '../engine/SoundSystem';
import { Raycaster } from '../engine/Raycaster';
import type { LineSegment } from '../engine/Raycaster';
import type { Map } from '../engine/Map';
import { eventBus } from '../engine/EventBus';

export class Player {
  pos: Vector2;
  dir: Vector2;
  radius: number = 10;

  speed: number = 75; // pixels per second

  // Health
  health: number = 100;
  maxHealth: number = 100;

  // Money
  money: number = 0;

  // Weapon stats (M4)
  ammo: number = 30;
  maxAmmo: number = 30;
  reserveAmmo: number = 120;
  isReloading: boolean = false;
  lastShotTime: number = 0;
  fireRate: number = 0.1; // seconds between shots

  reloadTimer: number = 0;
  reloadDuration: number = 2.0;

  // Stealth
  isADS: boolean = false;
  adsProgress: number = 0;

  // Cash pickup animation
  cashPickupAnimProgress: number = 0;
  cashPickupAnimDuration: number = 0.4; // seconds

  playerAngle: number = 0;
  gunAngle: number = 0;
  baseGunAngle: number = 0;
  gunPushBack: number = 0;
  lastValidAimDir: Vector2 = new Vector2(1, 0);
  currentSway: number = 0;
  swayTarget: number = 0;
  swayTimer: number = 0;
  accuracyPenalty: number = 0;
  playerTurnSpeed: number = Math.PI * 1.2; // heavy, deliberate body turning
  gunTurnSpeed: number = Math.PI * 2.5; // heavy gun turning (faster than body)

  pushingCabinetSpeedMult: number = 1.0;
  private footstepTimer: number = 0;

  private moveTowardsAngle(current: number, target: number, maxDelta: number): number {
    let diff = target - current;
    while (diff < -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    if (Math.abs(diff) <= maxDelta) return target;
    return current + Math.sign(diff) * maxDelta;
  }

  private clampAngleRelative(angle: number, referenceAngle: number, maxOffset: number): number {
    let diff = angle - referenceAngle;
    while (diff < -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    if (diff > maxOffset) return referenceAngle + maxOffset;
    if (diff < -maxOffset) return referenceAngle - maxOffset;
    return angle;
  }

  constructor(x: number, y: number) {
    this.pos = new Vector2(x, y);
    this.dir = new Vector2(1, 0);
  }

  update(
    dt: number,
    input: { w: boolean; a: boolean; s: boolean; d: boolean; rightClick: boolean },
    mousePos: Vector2,
    walls: LineSegment[],
    currentAccuracyAngle: number,
    map: Map
  ) {
    this.accuracyPenalty = Math.max(0, this.accuracyPenalty - (Math.PI / 2) * dt); // Recover 90 degrees per second
    const wasADS = this.isADS;
    this.isADS = input.rightClick;

    const adsSpeed = 1 / 0.075; // 75ms transition
    if (this.isADS) {
      this.adsProgress = Math.min(1, this.adsProgress + adsSpeed * dt);
    } else {
      this.adsProgress = Math.max(0, this.adsProgress - adsSpeed * dt);
    }

    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const needed = this.maxAmmo - this.ammo;
        const amountToReload = Math.min(needed, this.reserveAmmo);
        this.ammo += amountToReload;
        this.reserveAmmo -= amountToReload;
        this.isReloading = false;
        eventBus.emit('weapon:ammoChanged', {
          ammo: this.ammo,
          maxAmmo: this.maxAmmo,
          reserveAmmo: this.reserveAmmo,
          isReloading: this.isReloading,
          reloadDuration: this.reloadDuration,
        });
        eventBus.emit('weapon:reloaded', {
          ammo: this.ammo,
          reserveAmmo: this.reserveAmmo,
        });
      }
    }

    if (this.isADS && !wasADS) {
      soundSystem.playAimDownSights();
    } else if (!this.isADS && wasADS) {
      soundSystem.playAimUpSights();
    }

    // Cash pickup animation
    if (this.cashPickupAnimProgress > 0) {
      this.cashPickupAnimProgress = Math.max(0, this.cashPickupAnimProgress - dt);
    }

    // Movement
    const movementStartPos = this.pos;
    let moveDir = new Vector2(0, 0);
    if (input.w) moveDir.y -= 1;
    if (input.s) moveDir.y += 1;
    if (input.a) moveDir.x -= 1;
    if (input.d) moveDir.x += 1;

    if (moveDir.magSq() > 0) {
      moveDir = moveDir.normalize();

      let currentSpeed = this.speed;

      if (this.isADS) currentSpeed *= 0.5;
      currentSpeed *= this.pushingCabinetSpeedMult;

      this.pos = this.pos.add(moveDir.mul(currentSpeed * dt));
    }

    this.pushingCabinetSpeedMult = 1.0;

    // Wall collision
    for (const wall of walls) {
      const ab = wall.p2.sub(wall.p1);
      const p_a = this.pos.sub(wall.p1);
      let t = p_a.dot(ab) / ab.magSq();
      t = Math.max(0, Math.min(1, t));
      const closestPoint = wall.p1.add(ab.mul(t));

      const distSq = this.pos.distSq(closestPoint);
      if (distSq < this.radius * this.radius && distSq > 0) {
        const dist = Math.sqrt(distSq);
        const pushDist = this.radius - dist;
        const pushDir = this.pos.sub(closestPoint).normalize();
        this.pos = this.pos.add(pushDir.mul(pushDist));

        if (wall.isDoor && wall.id) {
          map.pushDoor(wall.id, pushDir, pushDist, closestPoint);
        }
      }
    }

    const moved = moveDir.magSq() > 0 && this.pos.distSq(movementStartPos) > 0.01;
    if (moved) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        soundSystem.playFootstep();
        this.footstepTimer = this.isADS ? 0.68 : 0.42;
      }
    } else {
      this.footstepTimer = 0;
    }

    // Aiming
    let targetAimDir = mousePos.sub(this.pos);
    if (targetAimDir.magSq() <= this.radius * this.radius) {
      targetAimDir = this.lastValidAimDir;
    } else {
      this.lastValidAimDir = targetAimDir;
    }
    const targetPlayerAngle = targetAimDir.magSq() > 0 ? Math.atan2(targetAimDir.y, targetAimDir.x) : this.playerAngle;
    this.playerAngle = this.moveTowardsAngle(this.playerAngle, targetPlayerAngle, this.playerTurnSpeed * dt);
    this.dir = new Vector2(Math.cos(this.playerAngle), Math.sin(this.playerAngle));

    const p = this.adsProgress;
    const gunPivotOffsetX = 8 * p;
    const gunPivotOffsetY = 8.5 * (1 - p);
    const cosA = Math.cos(this.playerAngle);
    const sinA = Math.sin(this.playerAngle);
    const gunWorldX = this.pos.x + gunPivotOffsetX * cosA - gunPivotOffsetY * sinA;
    const gunWorldY = this.pos.y + gunPivotOffsetX * sinA + gunPivotOffsetY * cosA;

    const gunLength = 18;
    const minAimDist = gunPivotOffsetX + Math.sqrt(gunLength * gunLength - gunPivotOffsetY * gunPivotOffsetY);
    const distToMouse = Math.sqrt(targetAimDir.magSq());
    const targetDist = Math.max(distToMouse, minAimDist);

    const targetAimPos = this.pos.add(
      targetAimDir.magSq() > 0 ? targetAimDir.normalize().mul(targetDist) : new Vector2(1, 0)
    );
    let targetGunAngle = Math.atan2(targetAimPos.y - gunWorldY, targetAimPos.x - gunWorldX);

    const fovHalfAngle = (80 * Math.PI) / 180;
    targetGunAngle = this.clampAngleRelative(targetGunAngle, this.playerAngle, fovHalfAngle);

    const prevBaseGunAngle = this.baseGunAngle;
    this.baseGunAngle = this.moveTowardsAngle(this.baseGunAngle, targetGunAngle, this.gunTurnSpeed * dt);
    this.baseGunAngle = this.clampAngleRelative(this.baseGunAngle, this.playerAngle, fovHalfAngle);

    this.gunPushBack = 0;
    const gunPivot = new Vector2(gunWorldX, gunWorldY);
    const gunDir = new Vector2(Math.cos(this.baseGunAngle), Math.sin(this.baseGunAngle));
    let minParam = gunLength;
    for (const wall of walls) {
      const hit = Raycaster.getIntersection(gunPivot, gunDir, wall);
      if (hit && hit.param > 0 && hit.param < minParam) {
        minParam = hit.param;
      }
    }
    const gunBuffer = 2;
    if (minParam < gunLength + gunBuffer) {
      this.gunPushBack = gunLength + gunBuffer - minParam;
    }

    let turnDelta = this.baseGunAngle - prevBaseGunAngle;
    while (turnDelta < -Math.PI) turnDelta += Math.PI * 2;
    while (turnDelta > Math.PI) turnDelta -= Math.PI * 2;

    if (Math.abs(turnDelta) > 0) {
      this.accuracyPenalty = Math.min(Math.PI / 8, this.accuracyPenalty + Math.abs(turnDelta) * 0.6);
    }

    this.swayTimer += dt;
    const swaySpeed = 1.5;
    const sway1 = Math.sin(this.swayTimer * swaySpeed);
    const sway2 = Math.sin(this.swayTimer * swaySpeed * 1.33 + 1.23);
    this.swayTarget = (sway1 + sway2) * 0.5;
    this.currentSway += (this.swayTarget - this.currentSway) * 15 * dt;
    this.gunAngle = this.baseGunAngle + this.currentSway * currentAccuracyAngle;
  }

  shoot(time: number, currentAccuracyAngle: number): boolean {
    if (this.isReloading) return false;
    if (time - this.lastShotTime < this.fireRate) return false;

    if (this.ammo > 0) {
      this.ammo--;
      this.lastShotTime = time;
      this.accuracyPenalty = Math.min(Math.PI / 8, this.accuracyPenalty + Math.PI / 32);

      this.currentSway = Math.random() * 2 - 1;
      this.gunAngle = this.baseGunAngle + this.currentSway * currentAccuracyAngle;

      soundSystem.playGunshot();

      eventBus.emit('weapon:ammoChanged', {
        ammo: this.ammo,
        maxAmmo: this.maxAmmo,
        reserveAmmo: this.reserveAmmo,
        isReloading: this.isReloading,
        reloadDuration: this.reloadDuration,
      });

      return true;
    } else {
      if (time - this.lastShotTime > this.fireRate * 2) {
        soundSystem.playEmptyMag();
        this.lastShotTime = time;
      }
      return false;
    }
  }

  reload(): boolean {
    if (this.isReloading || this.ammo === this.maxAmmo || this.reserveAmmo <= 0) return false;

    this.isReloading = true;
    this.reloadTimer = this.reloadDuration;

    eventBus.emit('weapon:ammoChanged', {
      ammo: this.ammo,
      maxAmmo: this.maxAmmo,
      reserveAmmo: this.reserveAmmo,
      isReloading: this.isReloading,
      reloadDuration: this.reloadDuration,
    });

    return true;
  }

  triggerCashPickupAnim(): void {
    this.cashPickupAnimProgress = this.cashPickupAnimDuration;
  }

  takeDamage(amount: number) {
    this.health = Math.max(0, this.health - amount);
    eventBus.emit('player:damaged', {
      health: this.health,
      maxHealth: this.maxHealth,
      amount,
    });
    eventBus.emit('player:healthChanged', {
      health: this.health,
      maxHealth: this.maxHealth,
    });
  }
}
