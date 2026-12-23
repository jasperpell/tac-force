import { canFire } from '../engine/Shot';
import { Vector2 } from '../engine/Vector2';
import { soundSystem } from '../engine/SoundSystem';
import { Raycaster } from '../engine/Raycaster';
import type { LineSegment } from '../engine/Raycaster';
import type { Map } from '../engine/Map';
import { eventBus } from '../engine/EventBus';
import { getWeaponIdForSlot, weaponRegistry } from '../assets/3d-models/WeaponRegistry';
import type { WeaponId } from '../assets/3d-models/types';
import { getWeaponGrip, gunLocalToWorld, gunPivotWorld, resolveCombatGrip } from '../assets/3d-models/gripPose';

export class Player {
  pos: Vector2;
  dir: Vector2;
  radius: number = 10;

  speed: number = 75; // pixels per second

  // Health
  health: number = 100;
  maxHealth: number = 100;
  isDead: boolean = false;

  // Money
  money: number = 0;

  // Weapon state
  activeWeaponSlot: 1 | 2 = 1;
  private weaponStates: Record<WeaponId, { ammo: number; reserve: number }> = {
    assault_rifle: { ammo: 30, reserve: 120 },
    pistol: { ammo: 17, reserve: 51 },
  };
  hasAssaultRifle: boolean = true;
  ammo: number = 30;
  maxAmmo: number = 30;
  reserveAmmo: number = 120;
  isReloading: boolean = false;
  lastShotTime = -Infinity;
  fireRate: number = 0.1;
  reloadTimer: number = 0;
  reloadDuration: number = 2.0;

  // Stealth
  isADS: boolean = false;
  adsProgress: number = 0;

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

  // Cash pick-up hand animation (front/off hand reaches for cash, tucks it into
  // the body, then returns to its resting spot on the gun). The hand travels at
  // a fixed speed, so each phase's duration scales with the distance it covers.
  static readonly PICKUP_HAND_SPEED = 140; // pixels per second
  static readonly PICKUP_MIN_PHASE_DURATION = 0.08; // seconds, avoids instant snapping
  static readonly DOOR_APPROACH_SPEED = 320; // faster reach to the door face
  static readonly DOOR_APPROACH_MIN_DURATION = 0.05;
  static readonly DOOR_PUSH_DURATION = 0.1; // brief contact synced to door, then hand returns

  pickupAnim: {
    phase: 'toItem' | 'toBody' | 'toGun';
    cashWorldPos: Vector2;
    phaseStartPos: Vector2;
    phaseElapsed: number;
    phaseDuration: number;
  } | null = null;

  // Door-opening hand animation (off hand reaches for the handle, pushes the
  // door open, then returns to the gun).
  doorAnim: {
    phase: 'toHandle' | 'push' | 'toGun';
    doorId: string;
    approachWorldPos: Vector2;
    doorHandlePos: Vector2;
    doorFaceNormal: Vector2;
    trackedHandlePos: Vector2;
    phaseStartPos: Vector2;
    phaseElapsed: number;
    phaseDuration: number;
  } | null = null;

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

  constructor(x: number, y: number, facing = 0) {
    this.pos = new Vector2(x, y);
    this.playerAngle = this.gunAngle = this.baseGunAngle = facing;
    this.dir = new Vector2(Math.cos(facing), Math.sin(facing));
    this.lastValidAimDir = this.dir.mul(200);
  }

  get equippedWeaponId(): WeaponId {
    return getWeaponIdForSlot(this.activeWeaponSlot);
  }

  getWeaponAmmo(id: WeaponId): { ammo: number; reserve: number; maxAmmo: number } {
    const weapon = weaponRegistry.get(id);
    if (id === this.equippedWeaponId) {
      return { ammo: this.ammo, reserve: this.reserveAmmo, maxAmmo: this.maxAmmo };
    }
    const state = this.weaponStates[id];
    return { ammo: state.ammo, reserve: state.reserve, maxAmmo: weapon.config.stats.magSize };
  }

  private saveCurrentWeaponState(): void {
    this.weaponStates[this.equippedWeaponId] = {
      ammo: this.ammo,
      reserve: this.reserveAmmo,
    };
  }

  private applyWeaponStats(id: WeaponId): void {
    const weapon = weaponRegistry.get(id);
    const state = this.weaponStates[id];
    this.maxAmmo = weapon.config.stats.magSize;
    this.fireRate = weapon.config.stats.fireRate;
    this.reloadDuration = weapon.config.stats.reloadDuration;
    this.ammo = state.ammo;
    this.reserveAmmo = state.reserve;
  }

  switchWeapon(slot: 1 | 2): void {
    if (this.isDead || slot === this.activeWeaponSlot) return;
    if (this.isReloading) {
      this.isReloading = false;
      this.reloadTimer = 0;
    }
    this.saveCurrentWeaponState();
    this.activeWeaponSlot = slot;
    this.applyWeaponStats(this.equippedWeaponId);
    eventBus.emit('weapon:ammoChanged', {
      ammo: this.ammo,
      maxAmmo: this.maxAmmo,
      reserveAmmo: this.reserveAmmo,
      isReloading: this.isReloading,
      reloadDuration: this.reloadDuration,
    });
  }

  update(
    dt: number,
    input: { w: boolean; a: boolean; s: boolean; d: boolean; rightClick: boolean },
    mousePos: Vector2,
    walls: LineSegment[],
    currentAccuracyAngle: number,
    map: Map,
    gunCollisionWalls: LineSegment[] = walls
  ) {
    if (this.isDead) return;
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

        if (wall.isDoor && wall.id) {
          map.pushDoor(wall.id, pushDir, pushDist, closestPoint);
        }
      }
    }

    const moved = moveDir.magSq() > 0 && this.pos.distSq(movementStartPos) > 0.01;
    if (moved) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        soundSystem.playFootstep(this.pos, this.pos, false, 'player');
        this.footstepTimer = this.isADS ? 0.68 : 0.42;
        if (!this.isADS) {
          eventBus.emit('player:footstep', { pos: this.pos.clone() });
        }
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

    const weapon = weaponRegistry.get(this.equippedWeaponId);
    const grip = getWeaponGrip(weapon.config);
    const combatGrip = resolveCombatGrip(grip, this.adsProgress);
    const gunPivotOffsetX = combatGrip.pivotOffsetX;
    const gunPivotOffsetY = combatGrip.pivotOffsetY;
    const cosA = Math.cos(this.playerAngle);
    const sinA = Math.sin(this.playerAngle);
    const gunWorldX = this.pos.x + gunPivotOffsetX * cosA - gunPivotOffsetY * sinA;
    const gunWorldY = this.pos.y + gunPivotOffsetX * sinA + gunPivotOffsetY * cosA;

    const gunLength = weapon.config.render.gunLength;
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
    for (const wall of gunCollisionWalls) {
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

  getGunTipPos(): Vector2 {
    const weapon = weaponRegistry.get(this.equippedWeaponId);
    const grip = getWeaponGrip(weapon.config);
    const gunLength = weapon.config.render.gunLength;
    const gunPivot = gunPivotWorld(this.pos, this.playerAngle, this.adsProgress, grip);
    const gunAngle = this.gunAngle;
    return new Vector2(
      gunPivot.x + Math.cos(gunAngle) * (gunLength - this.gunPushBack),
      gunPivot.y + Math.sin(gunAngle) * (gunLength - this.gunPushBack)
    );
  }

  shoot(time: number, currentAccuracyAngle: number): boolean {
    if (this.isDead || this.isReloading) return false;
    if (!canFire(time, this.lastShotTime, this.fireRate)) return false;

    const weapon = weaponRegistry.get(this.equippedWeaponId);
    const recoilMult = weapon.config.stats.recoil;

    if (this.ammo > 0) {
      this.ammo--;
      this.lastShotTime = time;
      this.accuracyPenalty = Math.min(
        Math.PI / 8,
        this.accuracyPenalty + (Math.PI / 32) * recoilMult
      );

      this.currentSway = Math.random() * 2 - 1;
      this.gunAngle = this.baseGunAngle + this.currentSway * currentAccuracyAngle;

      const isPistol = this.equippedWeaponId === 'pistol';
      soundSystem.playGunshot(this.getGunTipPos(), this.pos, false, isPistol ? 'pistol' : 'rifle');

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
        soundSystem.playEmptyMag(this.getGunTipPos(), this.pos, false);
        this.lastShotTime = time;
      }
      return false;
    }
  }

  pickupDroppedWeapon(id: WeaponId, reserveAmount: number): void {
    if (id === 'assault_rifle') {
      this.hasAssaultRifle = true;
    }

    if (id === this.equippedWeaponId) {
      this.reserveAmmo += reserveAmount;
    } else {
      this.weaponStates[id].reserve += reserveAmount;
    }

    eventBus.emit('weapon:ammoChanged', {
      ammo: this.ammo,
      maxAmmo: this.maxAmmo,
      reserveAmmo: this.reserveAmmo,
      isReloading: this.isReloading,
      reloadDuration: this.reloadDuration,
    });
  }

  pickupDroppedAssaultRifle(): void {
    this.pickupDroppedWeapon('assault_rifle', 60);
  }

  reload(): boolean {
    if (this.isDead || this.isReloading || this.ammo === this.maxAmmo || this.reserveAmmo <= 0) return false;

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

  // World-space resting position of the front/off hand (the hand gripping the
  // forward hand-guard of the gun), matching the geometry used in RenderSystem.
  getFrontHandWorldPos(): Vector2 {
    const weapon = weaponRegistry.get(this.equippedWeaponId);
    const grip = getWeaponGrip(weapon.config);
    const combatGrip = resolveCombatGrip(grip, this.adsProgress);
    const gunPivot = gunPivotWorld(this.pos, this.playerAngle, this.adsProgress, grip);
    const recoiledGunPivot = new Vector2(
      gunPivot.x + Math.cos(this.gunAngle) * -this.gunPushBack,
      gunPivot.y + Math.sin(this.gunAngle) * -this.gunPushBack
    );
    return gunLocalToWorld(
      recoiledGunPivot,
      this.gunAngle,
      combatGrip.offHandX,
      combatGrip.offHandY
    );
  }

  private handAnimPhaseDuration(fromPos: Vector2, toPos: Vector2, speed = Player.PICKUP_HAND_SPEED): number {
    const dist = fromPos.dist(toPos);
    const minDuration =
      speed === Player.DOOR_APPROACH_SPEED
        ? Player.DOOR_APPROACH_MIN_DURATION
        : Player.PICKUP_MIN_PHASE_DURATION;
    return Math.max(dist / speed, minDuration);
  }

  // Starts the pick-up hand animation. Returns false if a pick-up is already
  // in progress (only one hand available for this).
  startPickupAnimation(cashWorldPos: Vector2): boolean {
    if (this.pickupAnim || this.doorAnim) return false;

    const handStartPos = this.getFrontHandWorldPos();
    this.pickupAnim = {
      phase: 'toItem',
      cashWorldPos: cashWorldPos.clone(),
      phaseStartPos: handStartPos,
      phaseElapsed: 0,
      phaseDuration: this.handAnimPhaseDuration(handStartPos, cashWorldPos),
    };
    return true;
  }

  // Advances the pick-up animation. itemReached when the hand closes over the
  // item; bodyReached when the hand tucks it into the body.
  updatePickupAnimation(dt: number): { itemReached: boolean; bodyReached: boolean } {
    const anim = this.pickupAnim;
    if (!anim) return { itemReached: false, bodyReached: false };

    anim.phaseElapsed += dt;
    let itemReached = false;
    let bodyReached = false;

    if (anim.phaseElapsed >= anim.phaseDuration) {
      if (anim.phase === 'toItem') {
        itemReached = true;

        anim.phase = 'toBody';
        anim.phaseStartPos = anim.cashWorldPos;
        anim.phaseElapsed = 0;
        anim.phaseDuration = this.handAnimPhaseDuration(anim.cashWorldPos, this.pos);
      } else if (anim.phase === 'toBody') {
        bodyReached = true;

        const gunHandPos = this.getFrontHandWorldPos();
        anim.phase = 'toGun';
        anim.phaseStartPos = this.pos.clone();
        anim.phaseElapsed = 0;
        anim.phaseDuration = this.handAnimPhaseDuration(this.pos, gunHandPos);
      } else {
        this.pickupAnim = null;
      }
    }

    return { itemReached, bodyReached };
  }

  isPickingUpCash(): boolean {
    return this.pickupAnim !== null;
  }

  startDoorAnimation(
    doorId: string,
    approachWorldPos: Vector2,
    doorHandlePos: Vector2
  ): boolean {
    if (this.doorAnim || this.pickupAnim) return false;

    const handStartPos = this.getFrontHandWorldPos();
    let faceNormal = approachWorldPos.sub(doorHandlePos);
    if (faceNormal.magSq() > 0.001) {
      faceNormal = faceNormal.normalize();
    } else {
      faceNormal = new Vector2(1, 0);
    }

    this.doorAnim = {
      phase: 'toHandle',
      doorId,
      approachWorldPos: approachWorldPos.clone(),
      doorHandlePos: doorHandlePos.clone(),
      doorFaceNormal: faceNormal,
      trackedHandlePos: approachWorldPos.clone(),
      phaseStartPos: handStartPos,
      phaseElapsed: 0,
      phaseDuration: this.handAnimPhaseDuration(handStartPos, approachWorldPos, Player.DOOR_APPROACH_SPEED),
    };
    return true;
  }

  updateDoorAnimation(dt: number, map: Map): { handleReached: boolean } {
    const anim = this.doorAnim;
    if (!anim) return { handleReached: false };

    let handleReached = false;

    if (anim.phase === 'push') {
      anim.phaseElapsed += dt;
      const handlePos = map.getDoorHandleWorldPos(anim.doorId);
      if (handlePos) anim.trackedHandlePos = handlePos;

      if (anim.phaseElapsed >= Player.DOOR_PUSH_DURATION) {
        const gunHandPos = this.getFrontHandWorldPos();
        anim.phase = 'toGun';
        anim.phaseStartPos = anim.trackedHandlePos.clone();
        anim.phaseElapsed = 0;
        anim.phaseDuration = this.handAnimPhaseDuration(anim.trackedHandlePos, gunHandPos, Player.DOOR_APPROACH_SPEED);
      }
    } else {
      anim.phaseElapsed += dt;

      if (anim.phaseElapsed >= anim.phaseDuration) {
        if (anim.phase === 'toHandle') {
          handleReached = true;

          const handlePos = map.getDoorHandleWorldPos(anim.doorId);
          anim.trackedHandlePos = handlePos ?? anim.approachWorldPos.clone();
          anim.phase = 'push';
          anim.phaseStartPos = anim.trackedHandlePos.clone();
          anim.phaseElapsed = 0;
        } else {
          this.doorAnim = null;
        }
      }
    }

    return { handleReached };
  }

  isOpeningDoor(): boolean {
    return this.doorAnim !== null;
  }

  getDoorHandWorldPos(): Vector2 | null {
    const anim = this.doorAnim;
    if (!anim) return null;

    const lerp = (a: Vector2, b: Vector2, t: number) => a.add(b.sub(a).mul(t));

    if (anim.phase === 'toHandle') {
      const t = Math.min(1, anim.phaseElapsed / anim.phaseDuration);
      let pos = lerp(anim.phaseStartPos, anim.approachWorldPos, t);

      const pastDoor =
        pos.sub(anim.doorHandlePos).dot(anim.doorFaceNormal) < 0;
      if (pastDoor) {
        pos = anim.approachWorldPos.clone();
      }

      return pos;
    }

    if (anim.phase === 'push') {
      return anim.trackedHandlePos.clone();
    }

    const t = Math.min(1, anim.phaseElapsed / anim.phaseDuration);
    return lerp(anim.phaseStartPos, this.getFrontHandWorldPos(), t);
  }

  getAnimatedOffHandWorldPos(): Vector2 | null {
    return this.getDoorHandWorldPos() ?? this.getPickupHandWorldPos();
  }

  // Returns the current world-space position of the animated hand, or null
  // when no pick-up animation is in progress (hand should render normally).
  getPickupHandWorldPos(): Vector2 | null {
    const anim = this.pickupAnim;
    if (!anim) return null;

    const ease = (t: number) => t * t * (3 - 2 * t);
    const lerp = (a: Vector2, b: Vector2, t: number) => a.add(b.sub(a).mul(t));
    const t = ease(Math.min(1, anim.phaseElapsed / anim.phaseDuration));

    if (anim.phase === 'toItem') {
      return lerp(anim.phaseStartPos, anim.cashWorldPos, t);
    } else if (anim.phase === 'toBody') {
      return lerp(anim.phaseStartPos, this.pos, t);
    } else {
      return lerp(anim.phaseStartPos, this.getFrontHandWorldPos(), t);
    }
  }

  heal(amount: number): boolean {
    if (this.isDead || amount <= 0 || this.health >= this.maxHealth) return false;
    this.health = Math.min(this.maxHealth, this.health + amount);
    eventBus.emit('player:healthChanged', {
      health: this.health,
      maxHealth: this.maxHealth,
    });
    return true;
  }

  takeDamage(amount: number, sourcePos?: Vector2) {
    if (this.isDead || amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    eventBus.emit('player:damaged', {
      health: this.health,
      maxHealth: this.maxHealth,
      amount,
      sourcePos,
    });
    eventBus.emit('player:healthChanged', {
      health: this.health,
      maxHealth: this.maxHealth,
    });

    if (this.health <= 0) {
      this.isDead = true;
      this.isReloading = false;
      this.reloadTimer = 0;
      this.pickupAnim = null;
      this.doorAnim = null;
      eventBus.emit('player:died', {});
    }
  }
}
