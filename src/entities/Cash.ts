import { Vector2 } from '../engine/Vector2';
import type { Player } from './Player';
import type { LineSegment } from '../engine/Raycaster';
import { Raycaster } from '../engine/Raycaster';
import type { LargeCabinet } from './LargeCabinet';

function isPointInFOV(
  player: Player,
  targetPos: Vector2,
  walls: LineSegment[],
  largeCabinets: LargeCabinet[]
): boolean {
  const eyePos = player.pos.add(player.dir.mul(player.radius * 0.5));
  const toTarget = targetPos.sub(eyePos);
  const dist = toTarget.mag();

  if (dist === 0) return true;

  // 1. FOV Cone Angle check (80 degrees half-angle)
  const angleToTarget = Math.atan2(toTarget.y, toTarget.x);
  const playerAngle = Math.atan2(player.dir.y, player.dir.x);
  let diff = angleToTarget - playerAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff <= -Math.PI) diff += Math.PI * 2;

  const fovHalfAngle = (80 * Math.PI) / 180;
  if (Math.abs(diff) > fovHalfAngle) {
    return false;
  }

  // 2. Line of sight check against non-window walls and cabinets
  const dir = toTarget.mul(1 / dist);
  const visionWalls = [...walls.filter(w => !w.isWindow)];
  for (const cab of largeCabinets) {
    visionWalls.push(...cab.getVisionSegments(eyePos));
  }

  for (const wall of visionWalls) {
    const hit = Raycaster.getIntersection(eyePos, dir, wall);
    if (hit && hit.param > 0.1 && hit.param < dist - 1.0) {
      return false;
    }
  }

  return true;
}

export type BillData = {
  offset: Vector2;
  angle: number;
};

export class Cash {
  pos: Vector2;
  vel: Vector2;
  rotation: number;
  rotationSpeed: number;
  friction: number;
  isLanded: boolean = true;
  size: number = 5;

  isPlayerNearby: boolean = false;

  billCount: number;
  bills: BillData[] = [];

  getValue(): number {
    return this.billCount * 100;
  }

  constructor(pos: Vector2, vel: Vector2 = new Vector2(0, 0), rotation: number = Math.random() * Math.PI * 2) {
    this.pos = pos;
    this.vel = vel;
    this.rotation = rotation;
    this.rotationSpeed = (Math.random() - 0.5) * 5;
    this.friction = 4.0 + Math.random() * 2.0;

    // Equal 1/3 chance to spawn 1, 2, or 3 dollar bills
    const rand = Math.random();
    this.billCount = rand < 1 / 3 ? 1 : rand < 2 / 3 ? 2 : 3;

    const baseAngle = (Math.random() - 0.5) * 0.4;
    for (let i = 0; i < this.billCount; i++) {
      const offset = new Vector2((Math.random() - 0.5) * 2.2, (Math.random() - 0.5) * 2.2);
      const angle = baseAngle + (i === 0 ? 0 : (Math.random() > 0.5 ? 1 : -1) * (0.3 + Math.random() * 0.5) * i);
      this.bills.push({ offset, angle });
    }
  }

  update(
    _dt: number,
    player?: Player,
    walls: LineSegment[] = [],
    largeCabinets: LargeCabinet[] = []
  ) {
    if (player) {
      const dist = this.pos.dist(player.pos);
      const isWithin10px = (dist - player.radius) <= 10;

      if (isWithin10px) {
        this.isPlayerNearby = isPointInFOV(player, this.pos, walls, largeCabinets);
      } else {
        this.isPlayerNearby = false;
      }
    } else {
      this.isPlayerNearby = false;
    }
  }

  private drawSingleBill(ctx: CanvasRenderingContext2D, width: number, height: number) {
    // Drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(-width / 2 + 0.6, -height / 2 + 0.6, width, height);

    // Outer dark green bill border
    ctx.fillStyle = '#1c3b17';
    ctx.fillRect(-width / 2, -height / 2, width, height);

    // Main bill body - US dollar bill green
    const pad = 0.6;
    ctx.fillStyle = '#6b9e58';
    ctx.fillRect(-width / 2 + pad, -height / 2 + pad, width - pad * 2, height - pad * 2);

    // Inner fine border line
    ctx.strokeStyle = '#2d5423';
    ctx.lineWidth = 0.4;
    ctx.strokeRect(-width / 2 + pad + 0.3, -height / 2 + pad + 0.3, width - (pad + 0.3) * 2, height - (pad + 0.3) * 2);

    // Center oval portrait frame
    ctx.fillStyle = '#2d5423';
    ctx.beginPath();
    ctx.ellipse(0, 0, width * 0.18, height * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    // Center head silhouette / inner portrait
    ctx.fillStyle = '#85ba71';
    ctx.beginPath();
    ctx.ellipse(0, 0, width * 0.12, height * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Corner dollar marks
    ctx.fillStyle = '#1c3b17';
    const cx = width / 2 - 1.2;
    const cy = height / 2 - 1.0;

    ctx.fillRect(-cx - 0.4, -cy - 0.4, 0.8, 0.8);
    ctx.fillRect(cx - 0.4, -cy - 0.4, 0.8, 0.8);
    ctx.fillRect(-cx - 0.4, cy - 0.4, 0.8, 0.8);
    ctx.fillRect(cx - 0.4, cy - 0.4, 0.8, 0.8);
  }

  private drawETooltip(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);

    const radius = 5.5; // Circular badge, 11px diameter

    // Drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.arc(0.5, 0.5, radius, 0, Math.PI * 2);
    ctx.fill();

    // Dark HUD background (#0a0a0c)
    ctx.fillStyle = 'rgba(10, 10, 12, 0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    // White HUD border
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    // 'E' Key text in JetBrains Mono matching HUD font
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('E', 0, 0.5);

    ctx.restore();
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.rotation);

    const billWidth = 10.5;
    const billHeight = 5.0;

    for (const bill of this.bills) {
      ctx.save();
      ctx.translate(bill.offset.x, bill.offset.y);
      ctx.rotate(bill.angle);
      this.drawSingleBill(ctx, billWidth, billHeight);
      ctx.restore();
    }

    ctx.restore();

    // Draw 'E' tooltip covering the cash when player is within 10px and in FOV
    if (this.isPlayerNearby) {
      this.drawETooltip(ctx);
    }
  }
}

export class CashPickupAnimation {
  cash: Cash;
  elapsedTime: number = 0;
  duration: number = 0.6; // seconds
  phase1Duration: number = 0.2; // reaching out
  phase2Duration: number = 0.2; // completing outward arc with cash attached
  phase3Duration: number = 0.2; // pulling back to player

  handPos: Vector2;
  isComplete: boolean = false;
  initialCashPos: Vector2;
  scale: number = 1.0;
  alpha: number = 1.0;

  constructor(cash: Cash) {
    this.cash = cash;
    this.initialCashPos = new Vector2(cash.pos.x, cash.pos.y);
    this.handPos = new Vector2(cash.pos.x, cash.pos.y);
    this.cash.isPlayerNearby = false; // Disable tooltip/interaction during animation
  }

  update(dt: number, playerPos: Vector2, defaultLeftHandPos: Vector2, gunAngle: number) {
    this.elapsedTime += dt;
    if (this.elapsedTime >= this.duration) {
      this.elapsedTime = this.duration;
      this.isComplete = true;
    }

    const leftDir = new Vector2(-Math.sin(gunAngle), Math.cos(gunAngle));

    // Compute a smooth arc bulge for Phase 1
    const P_start = defaultLeftHandPos;
    const P_end = this.initialCashPos;
    const v = P_end.sub(P_start);
    let perp = new Vector2(-v.y, v.x);
    if (perp.magSq() > 0) {
      perp = perp.normalize();
      if (perp.dot(leftDir) < 0) {
        perp = perp.mul(-1);
      }
    }
    const bulgeDist = Math.min(v.mag() * 0.4, 40);
    const C_1 = P_start.add(P_end).mul(0.5).add(perp.mul(bulgeDist));

    if (this.elapsedTime <= this.phase1Duration) {
      // Phase 1: Reaching out from defaultLeftHandPos to initialCashPos
      const t = this.elapsedTime / this.phase1Duration;

      // Quadratic Bezier interpolation
      this.handPos = P_start.mul((1 - t) * (1 - t))
        .add(C_1.mul(2 * (1 - t) * t))
        .add(P_end.mul(t * t));

      this.scale = 1.0;
      this.alpha = 1.0;

      // Keep cash at original position
      this.cash.pos = this.initialCashPos;

    } else if (this.elapsedTime <= this.phase1Duration + this.phase2Duration) {
      // Phase 2: Continuing the outward left arc with cash attached
      const t = (this.elapsedTime - this.phase1Duration) / this.phase2Duration;

      // Tangent velocity at end of Phase 1 to ensure C1 continuity
      const V = P_end.sub(C_1);
      // We want the curve to continue smoothly, so C_2 is along the tangent V
      const C_2 = P_end.add(V.mul(0.5));

      // Peak swing point is shifted further to the left and slightly towards player
      const P_peak = this.initialCashPos.add(leftDir.mul(12)).add(playerPos.sub(this.initialCashPos).mul(0.25));

      // Quadratic Bezier from initialCashPos to P_peak with control point C_2
      this.handPos = this.initialCashPos.mul((1 - t) * (1 - t))
        .add(C_2.mul(2 * (1 - t) * t))
        .add(P_peak.mul(t * t));

      this.scale = 1.0;
      this.alpha = 1.0;

      // Attach cash to hand
      this.cash.pos = new Vector2(this.handPos.x, this.handPos.y);

    } else {
      // Phase 3: Pulling back to player center / inventory
      const t = (this.elapsedTime - (this.phase1Duration + this.phase2Duration)) / this.phase3Duration;

      const P_peak = this.initialCashPos.add(leftDir.mul(12)).add(playerPos.sub(this.initialCashPos).mul(0.25));

      // Straight line from P_peak to playerPos
      this.handPos = P_peak.mul(1 - t).add(playerPos.mul(t));

      // Fade out and scale down as hand returns to inventory
      this.scale = Math.max(0.3, 1.0 - t * 0.7);
      this.alpha = Math.max(0.0, 1.0 - t);

      // Attach cash to hand
      this.cash.pos = new Vector2(this.handPos.x, this.handPos.y);
    }
  }
}
