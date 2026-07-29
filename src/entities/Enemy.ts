import { Vector2 } from '../engine/Vector2';
import type { LineSegment } from '../engine/Raycaster';
import { soundSystem } from '../engine/SoundSystem';

export class Enemy {
  pos: Vector2;
  dir: Vector2;
  radius: number = 10;

  // Half of the player's ADS speed (player ADS speed = 75 * 0.5 = 37.5).
  static readonly WALK_SPEED = 75 * 0.5 * 0.5;

  playerAngle: number = 0;
  gunAngle: number = 0;
  baseGunAngle: number = 0;
  gunPushBack: number = 0;
  adsProgress: number = 0;

  playerTurnSpeed: number = Math.PI * 1.2;
  pushingCabinetSpeedMult: number = 1.0;

  health: number = 50;
  maxHealth: number = 50;
  isDead: boolean = false;
  hasDroppedGun: boolean = false;
  knockbackVel: Vector2 = new Vector2(0, 0);

  // The last position/pose the player actually saw this enemy at. Rendered as a
  // frozen "last known position" marker in the fog-of-war memory layer, while the
  // enemy's true live position is only ever drawn when currently in line of sight.
  lastSeenPos: Vector2 | null = null;
  lastSeenAngle: number = 0;

  private wanderAngle: number = Math.random() * Math.PI * 2;
  private wanderTimer: number = 0;
  private isIdle: boolean = false;
  private footstepTimer: number = 0;

  constructor(x: number, y: number) {
    this.pos = new Vector2(x, y);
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
    // Occasionally just stand still for a bit instead of walking.
    this.isIdle = Math.random() < 0.3;

    if (this.isIdle) {
      this.wanderTimer = 1.0 + Math.random() * 3.0;
    } else {
      this.wanderAngle = Math.random() * Math.PI * 2;
      this.wanderTimer = 1.5 + Math.random() * 2.5;
    }
  }

  takeDamage(amount: number, knockbackDir: Vector2, knockbackForce: number = 60) {
    if (this.isDead) return;

    this.health = Math.max(0, this.health - amount);
    this.knockbackVel = this.knockbackVel.add(knockbackDir.mul(knockbackForce));

    if (this.health <= 0) {
      this.isDead = true;
    }
  }

  update(dt: number, walls: LineSegment[]) {
    // Knockback decays quickly and still resolves against walls so a body/enemy
    // can't be shoved through geometry.
    if (this.knockbackVel.magSq() > 0.01) {
      this.pos = this.pos.add(this.knockbackVel.mul(dt));
      this.knockbackVel = this.knockbackVel.mul(Math.max(0, 1 - 10 * dt));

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
        }
      }
    } else {
      this.knockbackVel = new Vector2(0, 0);
    }

    if (this.isDead) return;

    this.wanderTimer -= dt;
    if (this.wanderTimer <= 0) {
      this.pickNewWanderState();
    }

    const startPos = this.pos;
    let currentSpeed = 0;

    if (!this.isIdle) {
      const moveDir = new Vector2(Math.cos(this.wanderAngle), Math.sin(this.wanderAngle));
      currentSpeed = Enemy.WALK_SPEED * this.pushingCabinetSpeedMult;
      this.pos = this.pos.add(moveDir.mul(currentSpeed * dt));
      this.pushingCabinetSpeedMult = 1.0;

      // Wall collision (mirrors Player's circle vs line-segment push-out)
      let hitWall = false;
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
          hitWall = true;
        }
      }

      if (hitWall) {
        this.pickNewWanderState();
      }

      const targetAngle = Math.atan2(moveDir.y, moveDir.x);
      this.playerAngle = this.moveTowardsAngle(this.playerAngle, targetAngle, this.playerTurnSpeed * dt);
      this.dir = new Vector2(Math.cos(this.playerAngle), Math.sin(this.playerAngle));
    }

    const moved = !this.isIdle && this.pos.distSq(startPos) > 0.01;
    if (moved) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        soundSystem.playFootstep();
        // Same distance-per-step as the player's hip-fire pace (75 px/s, 0.42s
        // between steps -> ~31.5px per step), scaled to this enemy's current speed.
        const stepDistance = 75 * 0.42;
        this.footstepTimer = stepDistance / Math.max(currentSpeed, 1);
      }
    } else {
      this.footstepTimer = 0;
    }
  }
}
